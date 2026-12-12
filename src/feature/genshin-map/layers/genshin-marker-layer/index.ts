import {
  CompositeLayer,
  type Accessor,
  type CompositeLayerProps,
  type Layer,
  type LayersList,
} from '@deck.gl/core'
import { IconLayer, ScatterplotLayer, type IconLayerProps } from '@deck.gl/layers'
import type { MarkerThin } from '../../types'
import mixtureFs from './mixture-icon-layer.fs.glsl?raw'
import { mixtureUniforms } from './mixture-icon-layer.uniforms'

export type IconMapping = Exclude<NonNullable<IconLayerProps['iconMapping']>, string>

interface MarkerInteractionProps {
  /** 当前渲染数组中的悬停索引，-1 表示无悬停。 */
  hoverIndex?: number
  /** 当前渲染数组中的选中索引，-1 表示无选中。 */
  activeIndex?: number
}

export interface GenshinMarkerLayerProps
  extends Partial<CompositeLayerProps>, MarkerInteractionProps {
  data: MarkerThin[]
  iconAtlas?: string
  iconMapping: IconMapping
  positionOffset?: [x: number, y: number]
  /** 状态纹理位掩码 accessor (per-instance,位于最底层),bit i 对应首行第 (i+1) 列的状态纹理 */
  getBottomMask?: Accessor<MarkerThin, number>
  /** 状态纹理位掩码 accessor (per-instance,位于最顶层),bit i 对应首行第 (i+1) 列的状态纹理 */
  getTopMask?: Accessor<MarkerThin, number>
  /** 状态纹理最大位数 (与 iconAtlas 首行状态纹理数一致,影响 shader 编译时常量 MIXTURE_MAX_STATE_BITS) */
  maxStateBits?: number
}

export interface MixtureIconLayerProps extends IconLayerProps<MarkerThin>, MarkerInteractionProps {
  /** 状态纹理位掩码 accessor (per-instance,位于最底层),bit i 对应首行第 (i+1) 列的状态纹理 */
  getBottomMask?: Accessor<MarkerThin, number>
  /** 状态纹理位掩码 accessor (per-instance,位于最顶层),bit i 对应首行第 (i+1) 列的状态纹理 */
  getTopMask?: Accessor<MarkerThin, number>
  /** 图标缩放倍率 (0~2,默认 1) - 以图标中心为原点 */
  iconScale?: number
  /** 图标平移偏移 (绝对像素,默认 [0, 0]) - 以图标中心为原点 */
  iconTranslate?: [number, number]
  /** 状态纹理最大位数 (影响 shader 编译时常量 MIXTURE_MAX_STATE_BITS) */
  maxStateBits?: number
}

/**
 * 支持状态位掩码混合的 IconLayer
 *
 * 渲染管线:
 * 1. 原始图标 → 在 vertex shader 中按 iconScale 缩放、按 iconTranslate 平移
 * 2. 在 fragment shader 中按"bottomMask 状态 → 原始纹理 → topMask 状态"的层级混合
 *
 * 状态纹理位置: iconAtlas 首行第 1 列起为 state[0]、state[1]...(第 0 列为 unknown fallback)
 * 状态纹理在 atlas 中的 X 偏移 = (i + 1) * (iconSize.x + iconGap)
 */
class MixtureIconLayer extends IconLayer<MarkerThin, MixtureIconLayerProps> {
  static layerName = 'MixtureIconLayer'

  static defaultProps = {
    ...IconLayer.defaultProps,
    getBottomMask: { type: 'accessor', value: 0 },
    getTopMask: { type: 'accessor', value: 0 },
    iconScale: 0.54,
    iconTranslate: [0, 0] as [number, number],
    maxStateBits: 8,
  }

  override initializeState() {
    super.initializeState()
    // 注册 per-instance 掩码属性 (float,size=1)
    // accessor 名 'getBottomMask' / 'getTopMask' 与 defaultProps 对应,
    // 属性名 instanceBottomMask / instanceTopMask 与 vs:#decl 中的 in 声明匹配,
    // bufferLayout 由继承的 _getModel() -> getBufferLayouts() 自动包含
    this.getAttributeManager()!.addInstanced({
      instanceBottomMask: { size: 1, accessor: 'getBottomMask', defaultValue: 0 },
      instanceTopMask: { size: 1, accessor: 'getTopMask', defaultValue: 0 },
    })
  }

  override getShaders() {
    const shaders = super.getShaders()
    return {
      ...shaders,
      fs: mixtureFs,
      modules: [...shaders.modules, mixtureUniforms],
      defines: {
        ...shaders.defines,
        // 状态纹理最大位数,由 maxStateBits prop 控制 (默认 8, bit 0~7)
        // 使用编译时常量以展开循环,修改此处需同步修改 fragment shader 中数组大小
        MIXTURE_MAX_STATE_BITS: Math.max(1, this.props.maxStateBits ?? 8),
      },
      inject: {
        ...shaders.inject,
        'vs:#decl': /* glsl */ `
in float instanceBottomMask;
in float instanceTopMask;
out vec2 vMixtureTextureCoords;
out vec2 vMixtureUV;
out vec2 vMixtureStateCoords[MIXTURE_MAX_STATE_BITS];
// per-instance 掩码传递给 fragment shader (flat: 禁止插值)
flat out float vBottomMask;
flat out float vTopMask;
flat out highp int vInteraction;
`,
        'vs:#main-end': /* glsl */ `
// === MixtureIconLayer: 传递 per-instance 掩码 ===
vBottomMask = instanceBottomMask;
vTopMask = instanceTopMask;

// 当前普通数组的实例索引与 Deck 拾取索引一致，同一点优先显示选中态。
vInteraction = gl_InstanceID == mixture.activeIndex ? 2 :
               gl_InstanceID == mixture.hoverIndex ? 1 : 0;

// === MixtureIconLayer: 计算缩放/平移后的原始纹理 UV 与各状态纹理 UV ===

// 1. 基础 quadUV ([0, 1] 区间,0 = 左上,1 = 右下)
vec2 quadUV = (positions.xy + 1.0) / 2.0;

// 2. 应用 iconScale: 以图标中心 (0.5, 0.5) 为原点缩放
//    iconScale < 1: 图标缩小,只显示中心区域
//    iconScale > 1: 图标放大,只看到中心 1/iconScale 范围
//    边界处理: max 防止 0 除
vec2 mixtureUV = (quadUV - 0.5) / max(mixture.mixtureIconScale, 0.0001) + 0.5;

// 3. 应用 iconTranslate: 以图标中心偏移 (绝对像素 → UV 空间)
//    iconSize 是 atlas 像素单位,instanceScale 来自 IconLayer vertex shader 主流程
//    X: 正向 = 屏幕右移 → UV 减小(采样左侧)
//    Y: deck.gl IconLayer 末尾 pixelOffset.y *= -1.0 翻转,UV 同步翻转
vec2 translateInUV = mixture.mixtureIconTranslate / (iconSize * instanceScale);
translateInUV.y = -translateInUV.y;
mixtureUV -= translateInUV;

// 4. 写入 vMixtureTextureCoords (原始纹理 UV)
vMixtureTextureCoords = mix(
  instanceIconFrames.xy,
  instanceIconFrames.xy + iconSize,
  mixtureUV
) / icon.iconsTextureDim;

// 4a. 输出 sprite-local UV,供 fragment shader 做越界判断
//     iconScale < 1 时 mixtureUV 会超出 [0, 1],若直接采样将读到 atlas 中相邻精灵
vMixtureUV = mixtureUV;

// 5. 计算每个状态纹理在当前 fragment 位置的 UV
//    状态 i 位于首行第 (i+1) 列:X 偏移 = (i+1) * (iconSize.x + mixtureIconGap),Y = 0
//    状态纹理不参与缩放/平移,使用与 quad 相同的 quadUV
for (int i = 0; i < MIXTURE_MAX_STATE_BITS; ++i) {
  float x = float(i + 1) * (iconSize.x + mixture.mixtureIconGap);
  vec2 stateRawCoord = vec2(x, 0.0);
  vMixtureStateCoords[i] = mix(
    stateRawCoord,
    stateRawCoord + iconSize,
    quadUV
  ) / icon.iconsTextureDim;
}
`,
      },
    }
  }

  override draw(opts: Parameters<IconLayer<MarkerThin, MixtureIconLayerProps>['draw']>[0]) {
    const { iconScale = 1, iconTranslate = [0, 0] } = this.props
    const model = this.state.model
    if (model) {
      model.shaderInputs.setProps({
        mixture: {
          mixtureIconScale: iconScale,
          mixtureIconTranslate: iconTranslate,
          // 与 stores/icon/render.worker.ts 的 DEFAULT_GAP 保持一致
          mixtureIconGap: 1,
          hoverIndex: this.props.hoverIndex,
          activeIndex: this.props.activeIndex,
        },
      })
    }
    super.draw(opts)
  }
}

const DEFAULT_POSITION = [0, 0] as [number, number]

const getMarkerTopMask = (marker: MarkerThin): number => {
  return marker.isOverlay ? 0b010 : 0
}

export class GenshinMarkerLayer extends CompositeLayer<GenshinMarkerLayerProps> {
  static layerName = 'GenshinMarkerLayer'

  #createPlaceholderLayer(param: { data: MarkerThin[]; offset: [number, number] }) {
    const [ox = 0, oy = 0] = param.offset
    return new ScatterplotLayer<MarkerThin>({
      id: `${this.id}-placeholder`,
      data: param.data,
      stroked: true,
      getPosition: ({ pos }) => [pos[0] + ox, pos[1] + oy],
      getFillColor: [255, 200, 0, 255],
      getLineColor: [0, 0, 0, 255],
      getLineWidth: 1,
      lineWidthMaxPixels: 1,
      getRadius: 16,
      radiusMinPixels: 4,
      radiusMaxPixels: 16,
      pickable: true,
      updateTriggers: {
        getPosition: param.offset,
      },
    })
  }

  #createMarkerLayer(param: {
    data: MarkerThin[]
    iconAtlas: string
    iconMapping: IconMapping
    offset: [number, number]
    getBottomMask?: Accessor<MarkerThin, number>
    getTopMask?: Accessor<MarkerThin, number>
    maxStateBits?: number
    updateTriggers?: CompositeLayerProps['updateTriggers']
  }) {
    const [ox = 0, oy = 0] = param.offset
    return new MixtureIconLayer({
      pickable: true,
      hoverIndex: this.props.hoverIndex ?? -1,
      activeIndex: this.props.activeIndex ?? -1,
      // 默认保留原有行为: state[0] (container) 渲染在底层
      getBottomMask: param.getBottomMask ?? 0b01,
      getTopMask: param.getTopMask ?? getMarkerTopMask,
      maxStateBits: param.maxStateBits,
      // 状态纹理数编译进 shader，改变位数时需要创建新的模型。
      id: `${this.id}-icons-${param.maxStateBits ?? 8}`,
      data: param.data,
      iconAtlas: param.iconAtlas,
      iconMapping: param.iconMapping,
      getPosition: ({ pos }) => [pos[0] + ox, pos[1] + oy],
      getIcon: ({ icon }) => icon,
      getSize: 40,
      updateTriggers: {
        getPosition: param.offset,
        getBottomMask: param.updateTriggers?.getBottomMask,
        getTopMask: param.updateTriggers?.getTopMask,
      },
    })
  }

  override renderLayers(): Layer | null | LayersList {
    const {
      data,
      iconAtlas,
      iconMapping,
      positionOffset = DEFAULT_POSITION,
      getBottomMask,
      getTopMask,
      maxStateBits,
      updateTriggers,
    } = this.props
    return [
      !iconAtlas
        ? this.#createPlaceholderLayer({
            data,
            offset: positionOffset,
          })
        : null,
      iconAtlas
        ? this.#createMarkerLayer({
            data,
            iconAtlas,
            iconMapping,
            offset: positionOffset,
            getBottomMask,
            getTopMask,
            maxStateBits,
            updateTriggers,
          })
        : null,
    ]
  }
}
