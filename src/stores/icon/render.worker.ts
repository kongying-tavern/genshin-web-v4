import type { IconLayerProps } from '@deck.gl/layers'
import { getCacheableAsset } from '@/api/services/assets/apiDefinitions'
import unknownIconUrl from '@/assets/unknown.png?no-inline'
import { createAsyncConcurrencyFactory } from '@/utils/common'
import { handleRequest } from '@/utils/worker'
import shaderCode from './render.wgsl?raw'

const CONCURRENCY_LIMIT = 100
const DEFAULT_SIZE = 64
const DEFAULT_GAP = 1
const DEFAULT_BACKGROUND: Color = [0, 0, 0, 0]
const DEFAULT_MAX_TEXTURE_SIZE = 8192

export type IconMapping = Exclude<Required<IconLayerProps>['iconMapping'], string>
type Color = [R: number, G: number, B: number, A: number]

interface RenderOptions {
  /** 精灵单元尺寸（宽度=高度） @default 64 */
  size: number
  /** 渲染间距 - 避免舍入精度导致的重叠 @default 1 */
  gap: number
  /** 纹理背景色 @default [0,0,0,0] */
  background: [R: number, G: number, B: number, A: number]
}

interface Layout {
  cols: number
  rows: number
}

interface AtlasSprite {
  bitmap: ImageBitmap
  x: number
  y: number
  width: number
  height: number
}

interface Atlas {
  width: number
  height: number
  background: Color
  sprites: AtlasSprite[]
}

export interface RenderResult {
  texture: Blob
  mapping: IconMapping
}

export interface RenderRequest {
  /** 图标列表 */
  data: { id: number; url: string }[]
  /** 状态列表 - 按顺序渲染 */
  state?: {
    key: string
    url: string
  }[]
  /** 渲染参数 */
  render?: Partial<RenderOptions>
}

// ============================== scoped state ==============================
/** 请求去重 */
const inflightRequests = new Map<string, Promise<ImageBitmap>>()

let fallbackPromise: Promise<ImageBitmap> | undefined

/** GPUDevice 单例（跨请求复用） */
let devicePromise: Promise<GPUDevice | null> | null = null

// ==============================   functions   ==============================
const ensureFallback = () =>
  (fallbackPromise ??= getCacheableAsset(unknownIconUrl)
    .then((blob) => createImageBitmap(blob))
    .catch((error) => {
      fallbackPromise = undefined
      throw error
    }))

const ensureDevice = async () => {
  if (devicePromise) return devicePromise
  if (!navigator.gpu) return null
  devicePromise = (async () => {
    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter || adapter.info?.isFallbackAdapter) return null
    const device = await adapter.requestDevice()
    // 设备丢失时重置单例，允许下次重新创建
    device.lost.then(() => {
      if (devicePromise) devicePromise = null
    })
    return device
  })()
  try {
    return await devicePromise
  } catch (err) {
    devicePromise = null
    throw err
  }
}

const calculateLayout = ({
  gap,
  size,
  maxTextureSize,
  iconCount,
  stateCount,
}: Omit<RenderOptions, 'background'> & {
  maxTextureSize: number
  iconCount: number
  stateCount: number
}): Layout => {
  const pitch = size + gap
  const maxCells = Math.floor((maxTextureSize + gap) / pitch)

  // 从 icon 总数计算的列数：预留 1 行状态后，使整体纹理尽可能接近正方形
  // 目标 cols ≈ iconRows + 1 且 cols * (cols - 1) >= iconCount
  const iconCols = iconCount > 0 ? Math.ceil((1 + Math.sqrt(1 + 4 * iconCount)) / 2) : 1
  // 从状态纹理数计算的列数：fallback + 各状态需在同一行容纳
  const stateCols = 1 + stateCount

  // 取二者最大值，且不超过纹理尺寸限制
  const cols = Math.min(Math.max(iconCols, stateCols), maxCells)

  // 行数：预留 1 行状态行 + icon 所需行数
  const iconRows = Math.ceil(iconCount / cols)
  const rows = iconRows + 1
  if (stateCols > cols || rows > maxCells) throw new Error('图标数量超出纹理尺寸限制')

  return { cols, rows }
}

function fitSprite(bitmap: ImageBitmap, size: number, cellX: number, cellY: number): AtlasSprite {
  const scale = Math.min(size / bitmap.width, size / bitmap.height)
  const width = bitmap.width * scale
  const height = bitmap.height * scale
  return { bitmap, x: cellX + (size - width) / 2, y: cellY + (size - height) / 2, width, height }
}

function renderCanvasAtlas({ width, height, background, sprites }: Atlas) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法创建图标纹理的 Canvas 2D 上下文')

  const [r, g, b, a] = background
  if (a > 0) {
    context.fillStyle = `rgb(${r} ${g} ${b} / ${a / 255})`
    context.fillRect(0, 0, width, height)
  }
  for (const sprite of sprites) {
    context.drawImage(sprite.bitmap, sprite.x, sprite.y, sprite.width, sprite.height)
  }
  return canvas.convertToBlob({ type: 'image/png' })
}

async function renderWebGPUAtlas(
  device: GPUDevice,
  { width, height, background, sprites }: Atlas,
  progress: (value: number, message: string) => void,
) {
  progress(82, '初始化 GPU 画布与管线')
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('webgpu')
  if (!context) throw new Error('不支持 WebGPU 画布上下文')

  const textures: GPUTexture[] = []
  let uvBuffer: GPUBuffer | undefined
  let posBuffer: GPUBuffer | undefined
  try {
    let validationError: GPUError | null
    device.pushErrorScope('validation')
    try {
      const format = navigator.gpu.getPreferredCanvasFormat()
      context.configure({ device, format, alphaMode: 'premultiplied' })

      const shaderModule = device.createShaderModule({ code: shaderCode })
      const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: {
          module: shaderModule,
          entryPoint: 'vs_main',
          buffers: [
            {
              arrayStride: 2 * 4,
              attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
            },
            {
              arrayStride: 2 * 4,
              attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x2' }],
            },
          ],
        },
        fragment: {
          module: shaderModule,
          entryPoint: 'fs_main',
          targets: [
            {
              format,
              blend: {
                color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
              },
            },
          ],
        },
        primitive: { topology: 'triangle-list' },
      })

      const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
      const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1])
      uvBuffer = device.createBuffer({
        size: uvs.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      })
      device.queue.writeBuffer(uvBuffer, 0, uvs)

      progress(86, '构建图标顶点数据')
      const positions = new Float32Array(sprites.length * 12)
      for (const [i, sprite] of sprites.entries()) {
        const x0 = (sprite.x / width) * 2 - 1
        const x1 = ((sprite.x + sprite.width) / width) * 2 - 1
        const y0 = 1 - (sprite.y / height) * 2
        const y1 = 1 - ((sprite.y + sprite.height) / height) * 2
        positions.set([x0, y0, x1, y0, x0, y1, x0, y1, x1, y0, x1, y1], i * 12)
      }
      posBuffer = device.createBuffer({
        size: positions.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      })
      device.queue.writeBuffer(posBuffer, 0, positions)

      progress(90, '上传纹理数据')
      const bindGroupLayout = pipeline.getBindGroupLayout(0)
      const bindGroups = sprites.map(({ bitmap }) => {
        const size: GPUExtent3D = [bitmap.width, bitmap.height, 1]
        const texture = device.createTexture({
          size,
          format: 'rgba8unorm',
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        })
        textures.push(texture)
        device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, size)
        return device.createBindGroup({
          layout: bindGroupLayout,
          entries: [
            { binding: 0, resource: sampler },
            { binding: 1, resource: texture.createView() },
          ],
        })
      })

      progress(94, '提交 GPU 渲染指令')
      const encoder = device.createCommandEncoder()
      const [r, g, b, a] = background
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            clearValue: { r: r / 255, g: g / 255, b: b / 255, a: a / 255 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      })
      pass.setPipeline(pipeline)
      pass.setVertexBuffer(1, uvBuffer)
      for (const [i, bindGroup] of bindGroups.entries()) {
        pass.setVertexBuffer(0, posBuffer, i * uvs.byteLength, uvs.byteLength)
        pass.setBindGroup(0, bindGroup)
        pass.draw(6, 1, 0, 0)
      }
      pass.end()
      device.queue.submit([encoder.finish()])
    } finally {
      validationError = await device.popErrorScope()
    }
    if (validationError) throw new Error(validationError.message)

    progress(97, '等待 GPU 渲染完成')
    await device.queue.onSubmittedWorkDone()
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    context.unconfigure()
    for (const texture of textures) texture.destroy()
    posBuffer?.destroy()
    uvBuffer?.destroy()
  }
}

// ==============================     core     ==============================
handleRequest<RenderRequest, RenderResult>(
  async ({ data: { data, state, render }, send, progress, signal }) => {
    progress(0, '初始化渲染环境')

    // 校验 fallback 资源
    const fallbackImageBitmap = await ensureFallback()

    const device = await ensureDevice().catch(() => null)
    const maxTextureSize = device?.limits.maxTextureDimension2D ?? DEFAULT_MAX_TEXTURE_SIZE

    // 初始化 mapping
    const { size = DEFAULT_SIZE, gap = DEFAULT_GAP, background = DEFAULT_BACKGROUND } = render ?? {}
    const mapping: IconMapping = Object.create(null)

    // 计算布局参数
    const layout = calculateLayout({
      maxTextureSize,
      size,
      gap,
      iconCount: data.length,
      stateCount: state?.length ?? 0,
    })

    // 设置 fallback 用的 unknown 图片
    const fallbackMapping: IconMapping[string] = {
      height: size,
      width: size,
      x: 0,
      y: 0,
      anchorX: size / 2,
      anchorY: size / 2,
    }
    mapping[-1] = fallbackMapping

    // 请求图片并计算和 set mapping
    const getIcon = createAsyncConcurrencyFactory(async (url: string) => {
      // 校验 url：忽略查询参数后，末尾必须包含文件后缀名，否则视为非法 url
      const pathname = url.split('?')[0]!.split('#')[0]!
      const lastSegment = pathname.substring(pathname.lastIndexOf('/') + 1)
      if (!/\.[^./]+$/.test(lastSegment)) throw new Error(`非法的图标 url，缺少文件后缀名：${url}`)

      const existing = inflightRequests.get(url)
      if (existing) {
        const bmp = await existing
        return bmp
      }
      const promise = getCacheableAsset(url, { signal, cacheError: true })
        .then((blob) => createImageBitmap(blob))
        .finally(() => inflightRequests.delete(url))
      inflightRequests.set(url, promise)
      const bmp = await promise
      return bmp
    }, CONCURRENCY_LIMIT)

    // 下载主图标
    const settled = await (async () => {
      const total = data.length
      if (total === 0) {
        progress(40, '无主图标需要下载')
        return [] as PromiseSettledResult<ImageBitmap>[]
      }
      progress(0, `准备下载 ${total} 个主图标`)
      let finished = 0
      const tasks = data.map(({ url }) =>
        getIcon(url).then(
          (value): PromiseSettledResult<ImageBitmap> => {
            finished += 1
            progress(Math.round((finished / total) * 40), `下载主图标中 ${finished}/${total}`)
            return { status: 'fulfilled', value }
          },
          (reason): PromiseSettledResult<ImageBitmap> => {
            finished += 1
            progress(Math.round((finished / total) * 40), `下载主图标中 ${finished}/${total}`)
            return { status: 'rejected', reason }
          },
        ),
      )
      return Promise.all(tasks)
    })()

    // 下载 state 图标
    const stateSettled = await (async () => {
      if (!state || state.length === 0) {
        progress(80, '无状态图标需要下载')
        return [] as PromiseSettledResult<ImageBitmap>[]
      }
      progress(40, `准备下载 ${state.length} 个状态图标`)
      let finished = 0
      const tasks = state.map(({ url }) =>
        getIcon(url).then(
          (value): PromiseSettledResult<ImageBitmap> => {
            finished += 1
            progress(
              40 + Math.round((finished / state.length) * 40),
              `下载状态图标中 ${finished}/${state.length}`,
            )
            return { status: 'fulfilled', value }
          },
          (reason): PromiseSettledResult<ImageBitmap> => {
            finished += 1
            progress(
              40 + Math.round((finished / state.length) * 40),
              `下载状态图标中 ${finished}/${state.length}`,
            )
            return { status: 'rejected', reason }
          },
        ),
      )
      return Promise.all(tasks)
    })()

    // 构建 mapping：第 0 行预留（fallback + 状态），图标从第 1 行开始铺开
    const pitch = size + gap
    const sprites = [fitSprite(fallbackImageBitmap, size, 0, 0)]
    for (const [i, result] of stateSettled.entries()) {
      if (result.status === 'fulfilled') {
        sprites.push(fitSprite(result.value, size, (i + 1) * pitch, 0))
      }
    }
    for (let i = 0; i < data.length; i++) {
      const { id } = data[i]
      const result = settled[i]
      if (result.status !== 'fulfilled') {
        // 请求失败：mapping 指向第一行的 fallback 区域
        mapping[id] = fallbackMapping
        continue
      }
      const col = i % layout.cols
      const row = 1 + Math.floor(i / layout.cols)
      const x = col * pitch
      const y = row * pitch
      sprites.push(fitSprite(result.value, size, x, y))
      mapping[id] = {
        x,
        y,
        width: size,
        height: size,
        anchorX: size / 2,
        anchorY: size / 2,
      }
    }

    signal.throwIfAborted()
    const atlas: Atlas = {
      width: layout.cols * pitch - gap,
      height: layout.rows * pitch - gap,
      background,
      sprites,
    }

    let texture: Blob | undefined
    if (device) {
      try {
        texture = await renderWebGPUAtlas(device, atlas, progress)
      } catch {
        signal.throwIfAborted()
      }
    }
    if (!texture) {
      progress(97, '使用 Canvas 2D 渲染纹理')
      texture = await renderCanvasAtlas(atlas)
    }

    progress(100, '渲染完成')
    send({ texture, mapping })
  },
)
