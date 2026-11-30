import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { styleText as style } from 'node:util'
import Vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import { defineConfig, loadEnv, type PluginOption, type ProxyOptions } from 'vite'
import VueRouter from 'vue-router/vite'
import * as z from 'zod'
import { zhCN } from 'zod/locales'
import { envSchema } from './envs/schema'
import { Logger } from './infrastructure/logger'
import { svgToPngPlugin } from './infrastructure/vite/svg-to-png-plugin'
import { version } from './package.json' with { type: 'json' }

z.config(zhCN())

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig(({ command, mode }) => {
  Logger.info(`current mode is: ${mode}`)

  const isBuild = command === 'build'
  const env = loadEnv(mode, path.resolve('envs')) as unknown as ImportMetaEnv
  const { error } = envSchema.safeParse(env)
  if (error) {
    throw new Error(`环境变量校验失败: ${error.message}`)
  }
  Logger.success('环境变量校验通过')

  const proxyList = [
    {
      name: '主服务',
      match: env.VITE_SERVICE_MAIN_URL,
      proxy: env.VITE_SERVICE_MAIN_PROXY,
    },
    {
      name: '配置服务',
      match: env.VITE_SERVICE_CONFIG_URL,
      proxy: env.VITE_SERVICE_CONFIG_PROXY,
    },
    {
      name: '资源服务',
      match: env.VITE_SERVICE_RESOURCE_URL,
      proxy: env.VITE_SERVICE_RESOURCE_PROXY,
    },
  ]

  const proxy = proxyList.reduce(
    (acc, item) => {
      if (!item.proxy) return acc
      Logger.info(`${item.name}代理已启用`)
      acc[item.match] = {
        target: item.proxy,
        changeOrigin: true,
        rewrite: (path) => path.replace(item.match, ''),
        configure: (proxy, _options) => {
          proxy.on('proxyRes', (_proxyReq, { url = '' }) => {
            const rewritten = url.replace(item.match, '')
            Logger.info(`${url}\n${style('green', '------√------->')} ${item.proxy}${rewritten}`)
          })
          proxy.on('error', (err, { url = '' }) => {
            const rewritten = url.replace(item.match, '')
            Logger.info(
              `${url}\n${style('red', '------×------->')} ${item.proxy}${rewritten} ${style('red', err.message)}`,
            )
          })
        },
      }
      return acc
    },
    {} as Record<string, ProxyOptions>,
  )

  return {
    envDir: path.resolve(__dirname, 'envs'),

    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(version),
    },

    server: {
      // 原神上线于 2020 年 9 月 28 日
      port: 20928,
      proxy,
      // 依赖扫描（esbuild）不会解析 .vue 的 script 块，只在 .vue 中引用的依赖
      // （如 deck.gl）要到浏览器访问路由时才会被发现，进而触发重新预构建与整页刷新。
      // 启动时预热入口与页面，让这些依赖在浏览器接入前就完成预构建。
      warmup: {
        clientFiles: ['./src/main.ts', './src/pages/**/*.vue'],
      },
    },

    resolve: {
      alias: {
        '@/': `${path.resolve(__dirname, 'src')}/`,
      },
    },

    build: {
      rolldownOptions: {
        output: {
          strictExecutionOrder: true,
          codeSplitting: {
            groups: [
              {
                name: 'deck-gl',
                test: /[\\/]node_modules[\\/]@deck\.gl[\\/]/,
                entriesAware: true,
                includeDependenciesRecursively: false,
              },
            ],
          },
        },
      },
    },

    optimizeDeps: {
      // 依赖扫描（esbuild）无法发现以下依赖，只能等浏览器真正请求时才发现，
      // 发现后 Vite 会重新预构建并整页刷新。提前声明可避免启动时的多次刷新。
      // - vue-router/experimental：由 vue-router 插件生成的虚拟模块 vue-router/auto-routes 引入
      // - protobufjs/minimal.js：只被 Worker（?worker&url）引用，扫描器不会进入 Worker 图
      include: ['vue-router/experimental', 'protobufjs/minimal.js'],
    },

    plugins: [
      VueRouter({
        dts: isBuild ? false : path.resolve(__dirname, 'types/router.d.ts'),
        exclude: isBuild ? ['src/pages/development.vue', 'src/pages/development/**'] : [],
      }),
      Vue() as PluginOption,
      UnoCSS(),
      AutoImport({
        dts: isBuild ? false : path.resolve(__dirname, 'types/auto-import.d.ts'),
        imports: ['vue'],
      }),
      svgToPngPlugin({
        assetsDir: path.resolve(__dirname, 'src/assets'),
      }),
    ],
  }
})
