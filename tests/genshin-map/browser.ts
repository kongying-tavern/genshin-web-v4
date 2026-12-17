import { mkdtemp, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
type ServiceFixture = (request: IncomingMessage, response: ServerResponse) => void

export async function openMapBrowser(t: TestContext, serve?: ServiceFixture) {
  const cache = await mkdtemp(join(projectRoot, 'node_modules', '.map-browser-'))
  let server: ViteDevServer | undefined
  let browser: Browser | undefined
  t.after(async () => {
    await browser?.close()
    await server?.close()
    await rm(cache, { recursive: true, force: true })
  })
  server = await createServer({
    root: projectRoot,
    cacheDir: cache,
    logLevel: 'error',
    optimizeDeps: { entries: ['src/main.ts', 'src/pages/**/*.vue', 'src/stores/**/*.worker.ts'] },
    server: { host: '127.0.0.1', port: 0, hmr: { overlay: false } },
    define: {
      'import.meta.env.VITE_SERVICE_MAIN_URL': JSON.stringify('/__map-test/main'),
      'import.meta.env.VITE_SERVICE_MAIN_BASIC_AUTH': JSON.stringify('test:test'),
      'import.meta.env.VITE_SERVICE_CONFIG_URL': JSON.stringify('/__map-test/config'),
      'import.meta.env.VITE_SERVICE_RESOURCE_URL': JSON.stringify('/__map-test/assets'),
    },
    plugins: [
      {
        name: 'map-test-service',
        configureServer(vite) {
          vite.middlewares.use(
            '/__map-test',
            serve ??
              ((_request, response) => {
                response.writeHead(404).end()
              }),
          )
        },
      },
    ],
  })
  await server.listen()
  const address = server.httpServer?.address()
  if (!address || typeof address === 'string') throw new Error('Missing Vite test port')
  const origin = `http://127.0.0.1:${address.port}`
  browser = await chromium.launch({
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: [
      '--enable-unsafe-swiftshader',
      '--enable-unsafe-webgpu',
      '--use-webgpu-adapter=swiftshader',
    ],
  })
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } })
  const page = await context.newPage()
  await context.route(/^https?:\/\//, (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    return route.abort('blockedbyclient')
  })
  return { page, origin, viteClient: server.environments.client }
}
