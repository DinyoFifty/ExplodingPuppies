import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import vinext from 'vinext'
import { releaseId } from '../../scripts/release.mjs'
import { configureToolEnvironment } from '../../scripts/tool-environment.mjs'

// The D1 integration tests exercise the original single-origin build.
export default defineConfig(async () => {
  configureToolEnvironment(resolve(import.meta.dirname, '../..'))
  const { cloudflare } = await import('@cloudflare/vite-plugin')
  return {
    publicDir: '../../public',
    define: {
      __EP_BUILD__: JSON.stringify(releaseId('legacy')),
      __EP_DEBUG__: false,
    },
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
        inspectorPort: false,
        config: {
          main: './worker/index.ts',
          compatibility_date: '2026-05-15',
          compatibility_flags: ['nodejs_compat'],
          d1_databases: [{
            binding: 'DB',
            database_name: 'exploding-puppies-local',
            database_id: '00000000-0000-4000-8000-000000000000',
          }],
        },
      }),
    ],
  }
})
