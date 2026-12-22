/**
 * Build every artifact this bundle publishes.
 *
 * One command produces all three, so a published package always carries a
 * complete set:
 * - `lib/` — the Host, plain ESM that Node runs as-is, copied verbatim so the
 *   published tree mirrors `src/host/`.
 * - `lib/client.js` — the Client, bundled for DSH's browser module loader.
 * - `lib/references/openui-lang.md` — the syntax reference the skill reads,
 *   generated from the same library the prompt uses.
 *
 * Run with `npm run build`. Everything it writes is untracked.
 */
import { build } from 'esbuild'
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineComponent, createLibrary, generateSystemPrompt } from '@openuidev/lang-core'
import { buildOpenUILibrary, buildPrompt } from '../src/host/openui-library.js'
import { createReferenceDocument } from './reference-document.mjs'

/** Build and wrap the Client without writing, so verification can compare it. */
export async function buildClientBundle() {
  const out = await build({
    entryPoints: ['src/client/index.jsx'],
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
  return `/* Client half of the dsh-conversation-visually bundle. Built by scripts/build.mjs — do not edit by hand. */
window.__ModuleLoader__.load({
  id: 'dsh-conversation-visually',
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

/** Copy every Host module into `lib/`, preserving its source form. */
export async function copyHostModules() {
  const modules = (await readdir('src/host', { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
    .map(entry => entry.name)
    .sort()
  await mkdir('lib', { recursive: true })
  await Promise.all(modules.map(module => copyFile(`src/host/${module}`, `lib/${module}`)))
  return modules.map(module => `lib/${module}`)
}

/** Generate the syntax reference the skill reads. */
export function buildReferenceDocument() {
  const library = buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent: () => null })
  const generatedPrompt = buildPrompt({ generateSystemPrompt, library })
  const langCoreVersion = JSON.parse(readFileSync('node_modules/@openuidev/lang-core/package.json', 'utf8')).version
  return { document: createReferenceDocument({ generatedPrompt, langCoreVersion }), langCoreVersion }
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isMainModule) {
  await rm('lib', { recursive: true, force: true })
  const [client, hostFiles] = await Promise.all([buildClientBundle(), copyHostModules()])
  const { document, langCoreVersion } = buildReferenceDocument()

  // `lib/` is created by copyHostModules, but the nested reference directory is
  // not, and a clean checkout has neither.
  await mkdir('lib/references', { recursive: true })
  await Promise.all([
    writeFile('lib/client.js', client),
    writeFile('lib/references/openui-lang.md', document),
  ])

  console.log('lib/client.js bytes:', client.length)
  console.log('lib host modules:', hostFiles.map(file => file.slice(4)).join(', '))
  console.log('lib/references/openui-lang.md bytes:', document.length)
  console.log('reference generated from @openuidev/lang-core', langCoreVersion)
}
