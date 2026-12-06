import vue from '@vitejs/plugin-vue'
import { readdirSync, readFileSync } from 'fs'
import type { LengthValue } from 'lightningcss'
import { join, resolve } from 'path'
import AutoImport from 'unplugin-auto-import/vite'
import { defineConfig } from 'vite'

const devPort = Number(process.env.XMCL_DEV_PORT ?? 3000)
const rootDir = import.meta.dirname

// Frees Craft renderer — the launcher shell plus the small branded game-log
// and data-migration windows. All html files in `src/` are picked up.
const entries = readdirSync(join(rootDir, './src'))
  .filter((f) => f.endsWith('.html'))
  .map((f) => join(rootDir, './src', f))

/**
 * Vite shared config, assign alias and root dir
 */
export default defineConfig({
  server: {
    port: devPort,
  },
  root: join(rootDir, './src'),
  base: '', // has to set to empty string so the html assets path will be relative
  define: {
    __FREES_VERSION__: JSON.stringify(readFileSync(resolve(rootDir, '../../../VERSION'), 'utf8').trim()),
  },
  build: {
    // Vite 8 treats `rollupOptions` as an alias of `rolldownOptions` and,
    // when both are set, the latter wins and silently drops the former's
    // `input` / `external`. Keep all rolldown inputs in `rolldownOptions`.
    rolldownOptions: {
      input: entries,
      external: ['electron'],
    },
    minify: 'terser',
    sourcemap: true,
    terserOptions: {
      keep_classnames: true,
      keep_fnames: true,
    },
    outDir: resolve(rootDir, './dist'),
    assetsInlineLimit: 0,
  },
  resolve: {
    alias: {
      undici: 'undici-shim',
      '@': join(rootDir, './src'),
    },
  },
  css: {
    // Convert every build-time `px` value to `rem` so the whole UI scales
    // with the root `<html>` font-size (see `useStyleTag` in
    // `src/composables/theme.ts`, which injects `html { font-size: <n>px }`
    // at runtime as the single un-converted scale anchor). This lets the
    // theme font-size setting act as a true whole-UI scale — icons, the
    // sidebar and controls included — without `zoom`/`transform`.
    //
    // Implementation: Lightning CSS (Rust) instead of a PostCSS plugin. Its
    // `Length` visitor is the fastest way to do the px→rem rewrite and it
    // runs on ALL CSS Vite processes — our source, Vuetify's compiled CSS
    // and UnoCSS's generated utilities alike. NOTE vs postcss-pxtorem:
    //   * `transformer: 'lightningcss'` disables PostCSS entirely.
    //   * The visitor is global — we CANNOT skip individual `node_modules`
    //     packages, so third-party widget px scales too (acceptable for a
    //     whole-UI scale, but less surgical than the postcss `exclude`).
    //   * The visitor also rewrites `@media` breakpoint lengths to rem, but
    //     this is a no-op in practice: per the Media Queries spec, `rem` in a
    //     media-query condition is anchored to the INITIAL font-size (16px),
    //     never the `<html>` element's cascaded size — so e.g. `60rem`
    //     always means 960px and breakpoints do NOT shift with the UI scale.
    transformer: 'lightningcss',
    lightningcss: {
      visitor: {
        // Keep <2px lengths (1px hairline borders/dividers) fixed — scaling
        // them makes borders blurry or vanish sub-pixel at smaller scales.
        Length(length: LengthValue): LengthValue | void {
          if (length.unit === 'px' && Math.abs(length.value) >= 2) {
            return { unit: 'rem', value: Math.round((length.value / 16) * 1e5) / 1e5 }
          }
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['electron', '@xmcl/utils', '@xmcl/resource'],
    rolldownOptions: {
    },
  },
  plugins: [
    vue(),

    AutoImport({
      imports: [
        'vue',
        {
          'vue-router': [
            'useRouter',
            'useRoute',
          ],
        },
      ],
      dts: 'auto-imports.d.ts',
      exclude: ['node_modules', /xmcl\/packages.+/],
      eslintrc: {
        enabled: true,
        filepath: './.eslintrc-auto-import.json',
        globalsPropValue: true,
      },
    }),
  ],
})
