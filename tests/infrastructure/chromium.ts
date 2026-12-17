import { chromium } from 'playwright'
import type { Browser, BrowserContextOptions, LaunchOptions } from 'playwright'

// Playwright 1.65 没有公开的默认参数查询接口。只调用进程内的参数生成函数，
// 不启动浏览器、不创建用户目录。升级后接口变化时必须在 launch 之前停止。
type InProcessChromium = {
  _connection?: {
    toImpl?(client: typeof chromium): {
      defaultArgs?(
        options: LaunchOptions,
        persistent: boolean,
        userDataDir: string,
      ): Promise<string[]>
    }
  }
}

const featureSwitch = '--disable-features='
const windowsAutofill = ['AutofillAiWalletPrivatePasses', 'AutofillAmbientAutofill']

export async function chromiumLaunchOptions(platform = process.platform): Promise<LaunchOptions> {
  const args = [
    '--enable-unsafe-swiftshader',
    '--enable-unsafe-webgpu',
    '--use-webgpu-adapter=swiftshader',
  ]
  const options: LaunchOptions = {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args,
  }
  if (platform !== 'win32') return options

  // https://issues.chromium.org/issues/541310282
  // 新配置目录下的自动填充检查可能导致 Windows 登录失败。Playwright 只追加
  // 自定义参数，必须精确替换原来的整项开关，避免覆盖其他默认禁用功能。
  const { _connection } = chromium as typeof chromium & InProcessChromium
  const impl = _connection?.toImpl?.(chromium)
  const defaults = await impl?.defaultArgs?.({ ...options, headless: true }, false, '')
  const switches = defaults?.filter((arg) => arg.startsWith(featureSwitch))
  if (switches?.length !== 1 || switches[0] === featureSwitch) {
    throw new Error('无法确认 Playwright 默认的 --disable-features，已停止启动 Windows Chromium')
  }

  const original = switches[0]
  const features = new Set(original.slice(featureSwitch.length).split(','))
  if (windowsAutofill.every((name) => features.has(name))) return options
  for (const name of windowsAutofill) features.add(name)
  options.ignoreDefaultArgs = [original]
  args.push(featureSwitch + [...features].join(','))
  return options
}

/** 每轮测试创建一次。保留首次启动的 Promise，启动失败时不逐例重试。 */
export function createTestBrowser() {
  let pending: Promise<Browser> | undefined
  let closed = false

  return {
    async newContext(options?: BrowserContextOptions) {
      if (closed) throw new Error('测试浏览器已关闭')
      pending ??= chromiumLaunchOptions().then((launch) => chromium.launch(launch))
      return (await pending).newContext(options)
    },
    async close() {
      if (closed) return
      closed = true
      // 启动失败已由 newContext 传给测试，此时没有需要关闭的实例。
      const browser = await pending?.catch(() => undefined)
      await browser?.close()
    },
  }
}
