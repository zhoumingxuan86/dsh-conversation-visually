/**
 * Regression checks for the dsh-conversation-visually bundle.
 * Run with `node verify.mjs` after `npm run build:reference && npm run build`.
 */
import { defineComponent, createLibrary, generateSystemPrompt, createParser, evaluateRoot } from '@openuidev/lang-core'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildOpenUILibrary, buildPrompt } from './lib/openui-library.js'
import { createReferenceDocument } from './reference-document.mjs'
import { buildClientBundle } from './build-client.mjs'
import { CANVAS_ISSUES, calculateEdgeEndpoints, normalizeCanvasProps } from './lib/canvas-data.js'
import { SKILL_RESOURCE_BASE, SKILL_RESOURCE_PATH } from './lib/index.js'
import { recordFenceErrors, resolveFenceError } from './src/fence-state.js'

let failures = 0
function check(name, condition, detail = '') {
  console.log(`${condition ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!condition) failures += 1
}

// --- 1. Canonical generated reference ---------------------------------------
const referencePath = 'references/openui-lang.md'
check('syntax reference exists', existsSync(referencePath))
const reference = existsSync(referencePath) ? readFileSync(referencePath, 'utf8') : ''
const library = buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent: () => null })
const generatedPrompt = buildPrompt({ generateSystemPrompt, library })
const langCoreVersion = JSON.parse(readFileSync('node_modules/@openuidev/lang-core/package.json', 'utf8')).version
const expectedReference = createReferenceDocument({ generatedPrompt, langCoreVersion })
check('reference exactly matches the complete generated document', reference === expectedReference, `@openuidev/lang-core ${langCoreVersion}`)
check('reference documents Canvas signature', reference.includes('Canvas(title: string'))
check('reference carries syntax rules and an example', reference.includes('## Syntax Rules') && reference.includes('root = Canvas('))
// Assert the section exists and carries at least one rule, not a specific
// sentence: the rule text is edited far more often than the section contract.
check(
  'reference places additional rules under their heading',
  /## Canvas 使用要求\n\n(?:- [^\n]+\n?)+$/.test(reference),
)
check('reference records the generator version', reference.includes(`@openuidev/lang-core@${langCoreVersion}`))
check('reference is lean (< 5KB)', reference.length < 5000, `${reference.length} chars`)
check('no plain-text or whole-response prompt traps', !reference.includes('respond with plain text') && !reference.includes('ENTIRE response must be valid openui-lang'))
check('no charts/forms advice or verbose hoisting lecture', !/charts for trends|forms for input|Hoisting & Streaming/.test(reference))
let invalidMarkerRejected = false
try {
  createReferenceDocument({ generatedPrompt: 'unexpected upstream structure', langCoreVersion })
} catch {
  invalidMarkerRejected = true
}
check('unknown upstream prompt structure fails loudly', invalidMarkerRejected)

// --- 2. Host skill resource contract ----------------------------------------
const hostSource = readFileSync('lib/index.js', 'utf8')
check('skill uses the canonical resource filename', SKILL_RESOURCE_PATH === 'openui-lang.md')
check('skill resource base is a references directory', SKILL_RESOURCE_BASE.kind === 'directory' && SKILL_RESOURCE_BASE.path.endsWith('/references'))
check('skill resource resolves to an existing file', existsSync(resolve(SKILL_RESOURCE_BASE.path, SKILL_RESOURCE_PATH)))
check('skill body does not repeat the references directory', !hostSource.includes('读取 `references/openui-lang.md`'))
check('host keeps trigger and read-before-writing guidance', hostSource.includes('何时使用') && hostSource.includes('先读语法规范'))

// --- 3. Client registration, locale and theme contracts ---------------------
const clientSource = readFileSync('src/index.jsx', 'utf8')
check('client registers both OpenUI fence names', clientSource.includes("registerFence('openui-lang'") && clientSource.includes("registerFence('openui'"))
check('client renders with OpenUI Renderer', clientSource.includes('<Renderer'))
check('client provides parser and renderer error fallbacks', clientSource.includes('<ErrorNotice') && clientSource.includes('RendererErrorBoundary'))
check('client does not swallow OpenUI errors', !clientSource.includes('onError={() => {}}'))
check('client has no parent effect that clears fresh parser reports', !/useEffect\(\(\) => \{\s*setErrors\(\[\]\)/.test(clientSource))
check('client injects and registers locale dictionaries', clientSource.includes("inject: ['slots', 'locale']") && clientSource.includes("ctx.locale.register('dsh-conversation-visually'"))
const english = JSON.parse(readFileSync('locale/en.json', 'utf8'))
const chinese = JSON.parse(readFileSync('locale/zh.json', 'utf8'))
const englishKeys = Object.keys(english.messages).sort()
const chineseKeys = Object.keys(chinese.messages).sort()
check('English and Chinese runtime messages are balanced', JSON.stringify(englishKeys) === JSON.stringify(chineseKeys))
check('all runtime messages are non-empty', [english.messages, chinese.messages].every(messages => Object.values(messages).every(value => typeof value === 'string' && value.length > 0)))
check(
  'empty fences have an explicit localized notice',
  clientSource.includes('showEmptyNotice') && english.messages.emptyFenceTitle && chinese.messages.emptyFenceTitle,
)
const allowedThemeTokens = new Set([
  '--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-overlay',
  '--dsw-alias-border-l1', '--dsw-alias-border-l2', '--dsw-alias-brand-primary',
  '--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-state-error-primary',
  '--dsw-alias-state-idle-primary', '--dsw-alias-state-success-primary', '--dsw-alias-state-warn-primary',
  '--dsw-specific-sidebar-fill',
])
const usedThemeTokens = [...new Set(clientSource.match(/--dsw-alias-[a-z0-9-]+/g) ?? [])]
check('client uses only known DSH theme tokens', usedThemeTokens.every(token => allowedThemeTokens.has(token)), usedThemeTokens.join(', '))
check('client supports keyboard layer navigation', ['ArrowRight', 'ArrowLeft', 'Home', 'End'].every(key => clientSource.includes(`event.key === '${key}'`)))
check('client preserves diagram readability with internal scrolling', clientSource.includes('minWidth: width') && clientSource.includes("overflowX: 'auto'"))

// --- 4. Built artifact -------------------------------------------------------
const built = readFileSync('lib/client.js', 'utf8')
const expectedClient = await buildClientBundle()
check('built client exactly matches a fresh source build', built === expectedClient)
check('built client is wrapped for the DSH module loader', built.includes('window.__ModuleLoader__.load'))
check('built client leaves React to the module table', built.includes('require("react")'))

// --- 5. Telemetry ------------------------------------------------------------
const librarySource = readFileSync('lib/openui-library.js', 'utf8')
const ownSources = [hostSource, librarySource, clientSource].join('\n')
check('own sources never enable OpenUI runtime telemetry', !/OPENUI_RUNTIME_TELEMETRY_ENABLED['"]?\s*[:=]\s*['"]?(?:1|true)/i.test(ownSources))
check('bundled client carries no telemetry opt-in assignment', !/OPENUI_RUNTIME_TELEMETRY_ENABLED\s*\]?\s*=\s*['"]?(?:1|true)/i.test(built))

// --- 6. OpenUI Lang round-trip ----------------------------------------------
const program = [
  'root = Canvas("什么是数据中台", diagrams, "一次沉淀、多处复用", table, cards)',
  'diagrams = [d1, d2]',
  'd1 = {"title": "总体架构", "caption": "链路视图", "layers": [l1]}',
  'l1 = {"id": "overview", "name": "分层视图", "nodes": [{"id": "src", "label": "数据源", "group": "blue", "desc": "分散数据"}, {"id": "serve", "label": "服务", "group": "amber", "desc": "服务供给"}], "edges": [{"from": "src", "to": "serve", "label": "治理"}]}',
  'd2 = {"title": "组织职责", "layers": [l2]}',
  'l2 = {"id": "org", "name": "协作", "nodes": [{"id": "biz", "label": "业务方", "group": "blue"}, {"id": "mid", "label": "中台团队", "group": "green"}], "edges": [{"from": "biz", "to": "mid"}]}',
  'table = {"columns": ["维度", "值"], "rows": [["归属", "组织资产"]]}',
  'cards = [{"title": "本质", "body": "资产复用", "tone": "blue"}]',
].join('\n')
const parsed = createParser(library.toJSONSchema(), 'Canvas').parse(program)
check('sample program parses without errors', parsed.root !== null && parsed.meta.errors.length === 0)
const root = parsed.root === null ? null : evaluateRoot(parsed, { library: library.toJSONSchema() })
const props = root?.props ?? {}
check('evaluated props preserve title and multiple diagrams', props.title === '什么是数据中台' && props.diagrams?.length === 2)
check('evaluated props preserve layers, table and cards', props.diagrams?.[0]?.layers?.length === 1 && props.table?.rows?.length === 1 && props.cards?.length === 1)
check('prompt allows independent multiple fences', !/回答末尾附\*\*一个\*\*|at most one ```openui-lang/.test(reference) && hostSource.includes('每个独立渲染'))

// --- 7. Render-safe data normalization --------------------------------------
const optionalNulls = normalizeCanvasProps({ title: '可选项', diagrams: [], subtitle: null, table: null, cards: null })
check('optional null placeholders remain valid without warnings', optionalNulls.issues.length === 0)
let nullPropsSafe = true
try {
  normalizeCanvasProps(null)
} catch {
  nullPropsSafe = false
}
check('null Canvas props normalize without throwing', nullPropsSafe)

const repaired = normalizeCanvasProps({
  title: '异常输入',
  diagrams: [null, {
    title: '有效图',
    layers: [null, {
      id: 'valid-layer', name: '有效层',
      nodes: [null, { id: 'a', label: 'A' }, { id: 'a', label: '重复' }, { id: 'b', label: 'B' }, {}],
      edges: [null, { from: 'a', to: 'b' }, { from: 'a', to: 'missing' }],
    }],
  }],
  table: { columns: ['甲', '乙'], rows: [null, ['短行'], ['完整', '行', '额外']] },
  cards: [null, { title: '卡片', body: '内容' }],
})
check('invalid diagrams and layers are skipped safely', repaired.diagrams.length === 1 && repaired.diagrams[0].layers.length === 1)
check('null and duplicate nodes are removed', repaired.diagrams[0].layers[0].nodes.map(node => node.id).join(',') === 'a,b')
check('dangling and null edges are removed', repaired.diagrams[0].layers[0].edges.length === 1)
check('null table rows are skipped and mismatched rows repaired', repaired.table.rows.length === 2 && repaired.table.rows.every(row => row.length === 2))
check('short table rows are padded and long rows truncated', repaired.table.rows[0][0] === '短行' && repaired.table.rows[0][1] === '' && repaired.table.rows[1].join(',') === '完整,行')
check('null cards are skipped safely', repaired.cards.length === 1)
const expectedIssues = [
  CANVAS_ISSUES.INVALID_DIAGRAM, CANVAS_ISSUES.INVALID_LAYER, CANVAS_ISSUES.INVALID_NODE,
  CANVAS_ISSUES.DUPLICATE_NODE_ID, CANVAS_ISSUES.INVALID_EDGE, CANVAS_ISSUES.DANGLING_EDGE,
  CANVAS_ISSUES.INVALID_TABLE_ROW, CANVAS_ISSUES.TABLE_COLUMN_MISMATCH, CANVAS_ISSUES.INVALID_CARD,
]
check('all repair categories are reported', expectedIssues.every(issue => repaired.issues.includes(issue)), repaired.issues.join(', '))

// --- 8. Visible arrow geometry ----------------------------------------------
const horizontal = calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 200, y: 0 }, 150, 62)
check('horizontal arrow starts outside the source rectangle', horizontal.start.x > 75)
check('horizontal arrow ends before the target rectangle', horizontal.end.x < 125)
const vertical = calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 0, y: 200 }, 150, 62)
check('vertical arrow ends before the target rectangle', vertical.end.y < 169)
const diagonal = calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 200, y: 120 }, 150, 62)
check('diagonal arrow uses finite boundary endpoints', [diagonal.start.x, diagonal.start.y, diagonal.end.x, diagonal.end.y].every(Number.isFinite))
check('self edges are rejected safely', calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 0, y: 0 }, 150, 62) === null)

// --- 8b. Fence error state survives the Renderer's passive-effect ordering --
const parserError = { source: 'parser', code: 'parse-failed', message: 'broken program' }
const firstReport = recordFenceErrors(null, 'root = Canvas(', [parserError])
check('a parser report is kept for its own code', resolveFenceError({ code: 'root = Canvas(', reported: firstReport, renderFailure: null }) === parserError)
check('the same report keeps its identity to avoid extra renders', recordFenceErrors(firstReport, 'root = Canvas(', [parserError]) === firstReport)
check('a report for other code is not shown', resolveFenceError({ code: 'root = Canvas("ok", [])', reported: firstReport, renderFailure: null }) === null)
check('an empty report renders normally', resolveFenceError({ code: 'root = Canvas(', reported: recordFenceErrors(null, 'root = Canvas(', []), renderFailure: null }) === null)
const renderCrash = { code: 'root = Canvas("x", [])', error: { message: 'component threw' } }
check('a render crash is reported for its own code', resolveFenceError({ code: 'root = Canvas("x", [])', reported: null, renderFailure: renderCrash }) === renderCrash.error)
check('a render crash from other code does not block new code', resolveFenceError({ code: 'root = Canvas("y", [])', reported: null, renderFailure: renderCrash }) === null)
check('the error boundary resets by code during render', clientSource.includes('getDerivedStateFromProps') && clientSource.includes('props.code === state.code'))
check('the renderer is not remounted to clear errors', !/<Renderer\s+key=/.test(clientSource))

// --- 9. Package documentation and version -----------------------------------
check('package README provides the detail-page fallback', existsSync('README.md') && readFileSync('README.md', 'utf8').includes('解析或渲染失败时'))
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
const lockfile = JSON.parse(readFileSync('package-lock.json', 'utf8'))
check('manifest and lockfile versions match', manifest.version === lockfile.version && manifest.version === lockfile.packages[''].version)
check('runtime data module is included in package files', manifest.files.includes('lib/canvas-data.js'))

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exitCode = failures === 0 ? 0 : 1
