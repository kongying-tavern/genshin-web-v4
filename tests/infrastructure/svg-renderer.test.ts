import assert from 'node:assert/strict'
import { mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { Logger } from '../../infrastructure/logger'
import { convertSingleSvgToPng, convertSvgToPng } from '../../infrastructure/svg-renderer'

for (const mode of ['batch', 'single']) {
  test(`${mode} SVG conversion only writes missing or changed PNGs`, async (t) => {
    t.mock.method(Logger, 'success', () => {})
    const dir = await mkdtemp(join(tmpdir(), 'svg-renderer-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const svg = join(dir, 'marker.svg')
    const png = join(dir, 'marker.png')
    const convert = () => (mode === 'batch' ? convertSvgToPng(dir) : convertSingleSvgToPng(svg))
    const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'

    await writeFile(svg, icon)
    await convert()
    assert.equal((await sharp(png).metadata()).width, 8)

    const old = new Date('2000-01-01T00:00:00Z')
    await utimes(png, old, old)
    await writeFile(svg, icon + '\n')
    await convert()
    assert.equal((await stat(png)).mtimeMs, old.getTime())

    await writeFile(svg, icon.replace('width="8"', 'width="16"'))
    await convert()
    assert.equal((await sharp(png).metadata()).width, 16)
  })
}
