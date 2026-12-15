// Bundle the Client half for DSH's browser module loader.
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Build and wrap the Client without writing, so verification can compare it. */
export async function buildClientBundle() {
  const out = await build({
    entryPoints: ['src-client/index.jsx'],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    // React and the JSX runtime come from the DSH browser module table.
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    // Keep the OpenUI devtools client out of the production bundle.
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  })

  const body = out.outputFiles[0].text
  return `/* Client half of the conversation-visually bundle. Built by build-client.mjs — do not edit by hand. */
window.__ModuleLoader__.load({
  id: '@local/dsh-conversation-visually',
  factory(require) {
    var module = { exports: {} }; var exports = module.exports;
    (function (module, exports) {
${body}
    })(module, exports);
    return module.exports;
  },
});
`
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isMainModule) {
  const wrapped = await buildClientBundle()
  writeFileSync('client.js', wrapped)
  console.log('client.js bytes:', wrapped.length)
}
