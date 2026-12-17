import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { Logger } from './logger'

export async function convertSvgToPng(sourceDir: string): Promise<void> {
  const files = await readdir(sourceDir)
  const svgFiles = files.filter((file) => file.endsWith('.svg'))

  if (svgFiles.length === 0) {
    Logger.info(`SVG 转 PNG: ${sourceDir} 目录下未找到 SVG 文件`)
    return
  }

  for (const svgFile of svgFiles) {
    await convertSingleSvgToPng(path.join(sourceDir, svgFile))
  }
}

export async function convertSingleSvgToPng(svgPath: string): Promise<void> {
  if (!svgPath.endsWith('.svg')) {
    return
  }

  const pngPath = svgPath.replace(/\.svg$/, '.png')

  try {
    const svgBuffer = await readFile(svgPath)
    const pngBuffer = await sharp(svgBuffer).png().toBuffer()
    // 避免其他 Vite 实例启动时重复写入相同资源，触发开发页面热更新。
    const existing = await readFile(pngPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
    })
    if (existing?.equals(pngBuffer)) return

    await writeFile(pngPath, pngBuffer)
    Logger.success(`SVG 转 PNG: ${path.basename(svgPath)} -> ${path.basename(pngPath)}`)
  } catch (error) {
    Logger.info(`SVG 转 PNG: 转换 ${path.basename(svgPath)} 失败 - ${(error as Error).message}`)
  }
}
