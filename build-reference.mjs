/**
 * Regenerate `references/openui-lang.md` from the installed OpenUI version.
 *
 * The skill body only points the model at this file; the syntax itself lives
 * here so an OpenUI upgrade refreshes the spec without touching plugin code or
 * reinstalling the bundle:
 *
 *   npm run build:reference
 */
import { defineComponent, createLibrary, generateSystemPrompt } from '@openuidev/lang-core'
import { writeFileSync, readFileSync } from 'node:fs'
import { buildOpenUILibrary, buildPrompt } from './lib/openui-library.js'
import { createReferenceDocument } from './reference-document.mjs'

const library = buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent: () => null })
const generated = buildPrompt({ generateSystemPrompt, library })
const langCore = JSON.parse(readFileSync('node_modules/@openuidev/lang-core/package.json', 'utf8'))
const doc = createReferenceDocument({ generatedPrompt: generated, langCoreVersion: langCore.version })

writeFileSync('references/openui-lang.md', doc)
console.log('references/openui-lang.md bytes:', doc.length)
console.log('generated from @openuidev/lang-core', langCore.version)
