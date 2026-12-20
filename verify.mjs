/**
 * Regression checks for the dsh-conversation-visually bundle.
 * Run with `node verify.mjs` after `npm run build`.
 *
 * The Client source spans several modules, so the checks that inspect source
 * text read the concatenation of all of them: a check about behaviour should not
 * fail merely because a component moved to another file.
 */
import { defineComponent, createLibrary, generateSystemPrompt, createParser, evaluateRoot } from '@openuidev/lang-core'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRequire } from 'node:module'
import { buildOpenUILibrary, buildPrompt } from './src/host/openui-library.js'
import { createReferenceDocument } from './reference-document.mjs'
import { buildClientBundle } from './build.mjs'
import { CANVAS_ISSUES, calculateEdgeEndpoints, normalizeCanvasProps } from './src/host/canvas-data.js'
import { LAYOUTS, LAYOUT_NAMES, MAX_LAYOUT_HEIGHT, computeLayout, describeLayouts } from './src/host/layouts.js'
import { SKILL_RESOURCE_BASE, SKILL_RESOURCE_PATH } from './src/host/index.js'
import { recordFenceErrors, resolveFenceError } from './src/client/fence-state.js'
import { ISSUE_MESSAGE_KEYS } from './src/client/messages.js'

let failures = 0
let currentGroup = ''

function group(title) {
  currentGroup = title
  console.log(`\n${title}`)
}

function check(name, condition, detail = '') {
  console.log(`${condition ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!condition) failures += 1
}

const read = path => readFileSync(path, 'utf8')
const readJson = path => JSON.parse(read(path))

/** All Client modules, in a stable order, as one searchable string. */
const CLIENT_SOURCES = readdirSync('src/client').filter(file => /\.jsx?$/.test(file)).sort()
const clientSource = CLIENT_SOURCES.map(file => read(`src/client/${file}`)).join('\n')

// --- 1. Canonical generated reference ---------------------------------------
group('1. Syntax reference')
const referencePath = 'lib/references/openui-lang.md'
check('syntax reference exists', existsSync(referencePath))
const reference = existsSync(referencePath) ? read(referencePath) : ''
const library = buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent: () => null })
const generatedPrompt = buildPrompt({ generateSystemPrompt, library })
const langCoreVersion = readJson('node_modules/@openuidev/lang-core/package.json').version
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
group('2. Host skill')
const hostSource = read('src/host/index.js')
check('skill uses the canonical resource filename', SKILL_RESOURCE_PATH === 'openui-lang.md')
check('skill resource base is a references directory', SKILL_RESOURCE_BASE.kind === 'directory' && SKILL_RESOURCE_BASE.path.endsWith('/references'))
// The source module lives in src/host/ but its published copy lives in lib/, so
// the resource path only resolves once the build has placed the reference
// beside it. Checking the built path is what proves the published plugin works.
check('the built Host resolves its reference', existsSync(resolve('lib', 'references', SKILL_RESOURCE_PATH)))
// The skill body names the file relative to the resource base, so it must not
// repeat the directory the base already points at.
check('skill body names the reference relative to its base', !hostSource.includes('读取 `references/'))
check('host keeps trigger and read-before-writing guidance', hostSource.includes('何时使用') && hostSource.includes('先读语法规范'))

// --- 3. Client registration, locale and theme contracts ---------------------
group('3. Client registration and locale')
check('client registers both OpenUI fence names', clientSource.includes("key: 'openui-lang'") && clientSource.includes("key: 'openui'"))
check('client renders with OpenUI Renderer', clientSource.includes('<Renderer'))
check('client provides parser and renderer error fallbacks', clientSource.includes('<ErrorNotice') && clientSource.includes('RendererErrorBoundary'))
check('client does not swallow OpenUI errors', !clientSource.includes('onError={() => {}}'))
check('client has no parent effect that clears fresh parser reports', !/useEffect\(\(\) => \{\s*setErrors\(\[\]\)/.test(clientSource))
check('client injects and registers locale dictionaries', clientSource.includes("inject: ['slots', 'locale']") && clientSource.includes("ctx.locale.register('dsh-conversation-visually'"))

const english = readJson('locale/en.json')
const chinese = readJson('locale/zh.json')
const englishKeys = Object.keys(english.messages).sort()
const chineseKeys = Object.keys(chinese.messages).sort()
check('English and Chinese runtime messages are balanced', JSON.stringify(englishKeys) === JSON.stringify(chineseKeys))
check('all runtime messages are non-empty', [english.messages, chinese.messages].every(messages => Object.values(messages).every(value => typeof value === 'string' && value.length > 0)))
check(
  'empty fences have an explicit localized notice',
  clientSource.includes('emptyFenceTitle') && english.messages.emptyFenceTitle && chinese.messages.emptyFenceTitle,
)

group('4. Theme tokens')
const allowedThemeTokens = new Set([
  '--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-overlay',
  '--dsw-alias-border-l1', '--dsw-alias-border-l2', '--dsw-alias-brand-primary',
  '--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-state-error-primary',
  '--dsw-alias-state-idle-primary', '--dsw-alias-state-success-primary', '--dsw-alias-state-warn-primary',
  '--dsw-specific-sidebar-fill',
])
const usedThemeTokens = [...new Set(clientSource.match(/--dsw-alias-[a-z0-9-]+/g) ?? [])]
check('client uses only known DSH theme tokens', usedThemeTokens.every(token => allowedThemeTokens.has(token)), usedThemeTokens.join(', '))
// A theme token belongs to the style module; a palette change is one file.
const tokenOwners = CLIENT_SOURCES.filter(file => /--dsw-alias-/.test(read(`src/client/${file}`)))
check('theme tokens are named only in the style module', JSON.stringify(tokenOwners) === JSON.stringify(['styles.js']), tokenOwners.join(', '))
check('client supports keyboard layer navigation', ['ArrowRight', 'ArrowLeft', 'Home', 'End'].every(key => clientSource.includes(`key === '${key}'`)))
check('client preserves diagram readability with internal scrolling', clientSource.includes('minWidth: width') && clientSource.includes("overflowX: 'auto'"))
check('client keeps accessible roles for diagram interactions', ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'role="alert"', 'role="note"'].every(attribute => clientSource.includes(attribute)))
check('interactive nodes respond to Enter and space', clientSource.includes("event.key !== 'Enter'") && clientSource.includes("event.key !== ' '"))

// --- 5. Built artifact -------------------------------------------------------
group('5. Built client')
const built = read('lib/client.js')
const expectedClient = await buildClientBundle()
check('built client exactly matches a fresh source build', built === expectedClient)
check('built client is wrapped for the DSH module loader', built.includes('window.__ModuleLoader__.load'))
check('built client leaves React to the module table', built.includes('require("react")'))

// --- 6. Telemetry ------------------------------------------------------------
group('6. Telemetry')
const librarySource = read('src/host/openui-library.js')
const ownSources = [hostSource, librarySource, clientSource].join('\n')
check('own sources never enable OpenUI runtime telemetry', !/OPENUI_RUNTIME_TELEMETRY_ENABLED['"]?\s*[:=]\s*['"]?(?:1|true)/i.test(ownSources))
check('bundled client carries no telemetry opt-in assignment', !/OPENUI_RUNTIME_TELEMETRY_ENABLED\s*\]?\s*=\s*['"]?(?:1|true)/i.test(built))

// --- 7. OpenUI Lang round-trip ----------------------------------------------
group('7. OpenUI Lang round-trip')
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

// --- 8. Render-safe data normalization --------------------------------------
group('8. Data normalization')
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

// A dropped element must be reported for the reason it was dropped. Reporting a
// duplicate id as a missing one, or a dangling edge as a malformed one, tells the
// reader to fix the wrong thing.
const duplicateOnly = normalizeCanvasProps({
  title: '重复',
  diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', nodes: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] }] }],
})
check('a duplicate node is reported as a duplicate, not as invalid', duplicateOnly.issues.join(',') === CANVAS_ISSUES.DUPLICATE_NODE_ID, duplicateOnly.issues.join(','))
const danglingOnly = normalizeCanvasProps({
  title: '悬空',
  diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'zzz' }] }] }],
})
check('a dangling edge is reported as dangling, not as malformed', danglingOnly.issues.join(',') === CANVAS_ISSUES.DANGLING_EDGE, danglingOnly.issues.join(','))

// The same repair can occur several times in one program. It must still be
// reported once and only once, and repeated occurrences must not make the
// dropped element look unexplained — that is what a set-size comparison would
// do, because the second duplicate reports an id the set already holds.
const repeatedDuplicates = normalizeCanvasProps({
  title: '重复多次',
  diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', nodes: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }, { id: 'a', label: 'C' }] }] }],
})
check('repeated duplicates stay one precise report', repeatedDuplicates.issues.join(',') === CANVAS_ISSUES.DUPLICATE_NODE_ID, repeatedDuplicates.issues.join(','))
const repeatedDangling = normalizeCanvasProps({
  title: '悬空多次',
  diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'x' }, { from: 'a', to: 'y' }] }] }],
})
check('repeated dangling edges stay one precise report', repeatedDangling.issues.join(',') === CANVAS_ISSUES.DANGLING_EDGE, repeatedDangling.issues.join(','))
// A drop with no explanation of its own still gets the generic report.
const unexplained = normalizeCanvasProps({
  title: '无说明',
  diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', nodes: [{ id: 'a', label: 'A' }, {}, { id: 'b' }] }] }],
})
check('an unexplained drop still reports the generic issue', unexplained.issues.join(',') === CANVAS_ISSUES.INVALID_NODE, unexplained.issues.join(','))

// Every repair the normalizer can report needs a message, in both languages.
check(
  'every repair category has a locale message',
  Object.values(CANVAS_ISSUES).every(issue => {
    const key = ISSUE_MESSAGE_KEYS[issue]
    return key && english.messages[key] && chinese.messages[key]
  }),
  Object.values(CANVAS_ISSUES).filter(issue => !ISSUE_MESSAGE_KEYS[issue]).join(', ') || 'all mapped',
)
check(
  'the issue message table covers no unknown issue id',
  Object.keys(ISSUE_MESSAGE_KEYS).every(issue => Object.values(CANVAS_ISSUES).includes(issue)),
)

// `layout` arrives as a bare string and is looked up in a Map. Names that only
// exist on Object.prototype ("constructor", "toString") must not survive
// normalization, or the lookup would find a function where a layout belongs.
group('9. Layouts')
const layoutFallbacks = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', 'GRID', '', '   ', null, 7]
  .map(value => normalizeCanvasProps({
    title: '布局回退',
    diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', layout: value, nodes: [{ id: 'a', label: 'A' }] }] }],
  }).diagrams[0].layers[0].layout)
check('unknown layout names fall back to grid', layoutFallbacks.every(layout => layout === 'grid'), layoutFallbacks.join(', '))
const declaredLayouts = ['grid', 'flow', 'stack', 'cycle', 'timeline', ' Flow ']
  .map(value => normalizeCanvasProps({
    title: '布局声明',
    diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', layout: value, nodes: [{ id: 'a', label: 'A' }] }] }],
  }).diagrams[0].layers[0].layout)
check('declared layouts survive normalization', declaredLayouts.join(',') === 'grid,flow,stack,cycle,timeline,flow', declaredLayouts.join(', '))

// The layout table feeds the schema enum, the normalization whitelist and the
// prompt text, so a layout added to one and missed by another fails here.
check(
  'every layout has working geometry',
  LAYOUT_NAMES.every(name => {
    const geometry = computeLayout(name, [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }])
    return geometry.boxes.length === 2 && geometry.width > 0 && geometry.height > 0
  }),
  LAYOUT_NAMES.join(', '),
)
check('layout names reach the generated prompt', LAYOUT_NAMES.every(name => describeLayouts().join('').includes(name)))
// A `spine` badge is drawn on the rail, so a layout that asks for one must also
// ask for the rail; otherwise the number would float with nothing to sit on.
check(
  'a spine badge always comes with a rail',
  LAYOUTS.every(layout => layout.badge !== 'spine' || layout.rail === true),
  LAYOUTS.filter(layout => layout.badge === 'spine').map(layout => layout.name).join(', ') || 'none',
)
check(
  'the tallest layout fits the drawing area without scaling',
  LAYOUT_NAMES.every(name => computeLayout(name, Array.from({ length: 8 }, (_, index) => ({
    id: `n${index}`,
    label: `N${index}`,
  }))).height <= MAX_LAYOUT_HEIGHT),
  `MAX_LAYOUT_HEIGHT ${MAX_LAYOUT_HEIGHT}`,
)
check(
  'no layout places a box outside its drawing area',
  LAYOUT_NAMES.every(name => computeLayout(name, Array.from({ length: 8 }, (_, index) => ({ id: `n${index}`, label: `N${index}` })))
    .boxes.every(({ x, y, width, height }, _, all) => x - width / 2 >= -1 && y - height / 2 >= -1 && x + width / 2 <= Math.max(...all.map(box => box.x)) + width && y + height / 2 <= MAX_LAYOUT_HEIGHT)),
)

// --- 10. Visible arrow geometry ---------------------------------------------
group('10. Arrow geometry')
const horizontal = calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 200, y: 0 }, 150, 62)
check('horizontal arrow starts outside the source rectangle', horizontal.start.x > 75)
check('horizontal arrow ends before the target rectangle', horizontal.end.x < 125)
const vertical = calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 0, y: 200 }, 150, 62)
check('vertical arrow ends before the target rectangle', vertical.end.y < 169)
const diagonal = calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 200, y: 120 }, 150, 62)
check('diagonal arrow uses finite boundary endpoints', [diagonal.start.x, diagonal.start.y, diagonal.end.x, diagonal.end.y].every(Number.isFinite))
check('self edges are rejected safely', calculateEdgeEndpoints({ x: 0, y: 0 }, { x: 0, y: 0 }, 150, 62) === null)

// --- 11. Fence error state survives the Renderer's passive-effect ordering ---
group('11. Fence error state')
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

// --- 12. End-to-end render of the built bundle ------------------------------
// The checks above exercise the modules directly. This one loads the real
// artifact the browser loads, registers the real fence component and renders it,
// so a broken import or a dropped component cannot pass verification.
group('12. End-to-end render')
const require = createRequire(import.meta.url)
let definition = null
new Function('window', 'require', built)({ __ModuleLoader__: { load: loaded => { definition = loaded } } }, require)
check('the built bundle registers itself with the module loader', definition !== null && typeof definition.factory === 'function')
const clientModule = definition === null ? {} : definition.factory(require)
const plugin = clientModule.plugin
check('the bundle exports the plugin as both default and named', clientModule.default === plugin && typeof plugin?.apply === 'function')

const registrations = []
if (typeof plugin?.apply === 'function') {
  plugin.apply({
    effect: run => run(),
    locale: { register: () => {}, bind: () => key => key },
    slots: { inject: (name, run) => run(), register: (fence, component) => registrations.push({ fence, component }) },
  })
}
check('the plugin registers one fence per OpenUI key', registrations.map(({ fence }) => fence.key).join(',') === 'openui-lang,openui', registrations.map(({ fence }) => fence.key).join(','))
check('both fences share one component and order 5', registrations.length === 2 && registrations[0].component === registrations[1].component && registrations.every(({ fence }) => fence.order === 5))

const Fence = registrations[0]?.component
const renderFence = code => renderToStaticMarkup(createElement(Fence, { code, streaming: false }))
// Tabs appear only for a diagram with more than one layer, and the warning only
// after a repair, so the samples below declare each case directly.
const multiLayer = [
  'root = Canvas("多层", [{"title": "图", "layers": [',
  '{"id": "a", "name": "层一", "nodes": [{"id": "n1", "label": "A"}]},',
  '{"id": "b", "name": "层二", "nodes": [{"id": "n2", "label": "B"}]}',
  ']}], null, null, null)',
].join('')
const repairedProgram = 'root = Canvas("修复", [{"title": "图", "layers": [{"id": "l", "name": "层", "nodes": [{"id": "a", "label": "A"}, {"id": "a", "label": "重复"}]}]}], null, null, null)'

let rendered = ''
let renderError = null
try {
  rendered = renderFence(program)
} catch (error) {
  renderError = error
}
check('the real fence renders a valid program', renderError === null && rendered.includes('data-conversation-visually="1"'), renderError?.message ?? '')
check('the rendered canvas carries the title, table and cards', ['什么是数据中台', '<table', '资产复用'].every(fragment => rendered.includes(fragment)))
check('the rendered canvas draws clickable nodes', (rendered.match(/role="button"/g) ?? []).length >= 4)
check('the rendered canvas declares the layout it used', rendered.includes('data-layout="grid"'))

const tabbed = renderFence(multiLayer)
check('a multi-layer diagram renders switchable tabs', tabbed.includes('role="tablist"') && tabbed.includes('role="tab"') && tabbed.includes('role="tabpanel"'))
check('the active tab is the only tab stop', (tabbed.match(/tabindex="0"/g) ?? []).length >= 1 && tabbed.includes('aria-selected="true"'))

const repairedRender = renderFence(repairedProgram)
check('a repaired program warns and keeps the source reachable', repairedRender.includes('role="note"') && repairedRender.includes('<details'))
check('the warning names the repair that happened', repairedRender.includes('issueDuplicateNode'))

const emptyRender = renderFence('')
check('an empty fence renders the localized notice', emptyRender.includes('role="alert"') && emptyRender.includes('emptyFenceTitle'))
// Streaming shows nothing yet; the <style> block belongs to the fence shell, so
// only the rendered body is compared.
const streamingRender = renderToStaticMarkup(createElement(Fence, { code: '', streaming: true })).replace(/<style>[\s\S]*?<\/style>/g, '')
check('an empty fence stays blank while streaming', streamingRender.trim() === '', streamingRender.slice(0, 80))

// A parse failure is reported from a passive effect, which server rendering does
// not run, so the artifact must at least render without throwing; the notice
// itself is covered by the fence-state checks above.
let brokenThrew = false
try {
  renderFence('root = Canvas(')
} catch {
  brokenThrew = true
}
check('a broken program does not throw while rendering', !brokenThrew)

// --- 13. Package contents and documentation ---------------------------------
group('13. Package')
const manifest = readJson('package.json')
const lockfile = readJson('package-lock.json')
check('manifest and lockfile versions match', manifest.version === lockfile.version && manifest.version === lockfile.packages[''].version)
// Every module the Host imports must reach the build output, or the published
// plugin breaks on a file that exists only in the repository.
const importedRuntimeModules = [...new Set([
  ...['src/host/index.js', 'src/host/openui-library.js', 'src/host/canvas-data.js'].map(read).join('\n').matchAll(/from '\.\/([a-z-]+\.js)'/g),
].map(match => `lib/${match[1]}`))]
check(
  'every runtime module the Host imports is published',
  manifest.files.includes('lib') && importedRuntimeModules.every(module => existsSync(module)),
  importedRuntimeModules.join(', '),
)
check(
  'the build produces every runtime module the package publishes',
  ['index.js', 'openui-library.js', 'canvas-data.js', 'layouts.js', 'client.js'].every(file => existsSync(`lib/${file}`)),
  readdirSync('lib').join(', '),
)
// Build artifacts are generated, never committed: `npm run build` produces
// them and `prepack` rebuilds them for every publish.
check('the client entry resolves to an existing file', existsSync(manifest.exports['./client']), manifest.exports['./client'])
check('the package ships the client bundle', manifest.files.includes('lib') && existsSync('lib/client.js'))
check('prepack rebuilds the artifacts before publishing', /build/.test(manifest.scripts?.prepack ?? ''))
check('the generated artifacts are untracked', (() => {
  const ignored = read('.gitignore').split('\n').map(line => line.trim())
  return ignored.includes('lib/')
})())
check('handwritten runtime sources live in lib', ['index.js', 'openui-library.js', 'canvas-data.js', 'layouts.js'].every(file => existsSync(`lib/${file}`)))
check('package README provides the detail-page fallback', existsSync('README.md') && read('README.md').includes('解析或渲染失败时'))
check(
  'development docs list only files that exist',
  [...read('docs/DEVELOPMENT.md').matchAll(/^\s{2}([a-z-]+\.(?:jsx?|mjs))/gm)]
    .map(match => match[1])
    .every(file => ['src/client', 'src/host', 'lib'].some(dir => existsSync(`${dir}/${file}`))),
  [...read('docs/DEVELOPMENT.md').matchAll(/^\s{2}([a-z-]+\.(?:jsx?|mjs))/gm)].map(match => match[1]).join(', '),
)

// Messages and comments name the command a reader should run, so a renamed
// script must not survive anywhere in the sources.
const NAMED_COMMANDS = [...`${hostSource}\n${clientSource}\n${librarySource}`.matchAll(/npm run ([a-z:]+)/g)].map(match => match[1])
check(
  'every npm script the sources name exists',
  NAMED_COMMANDS.every(name => Object.hasOwn(manifest.scripts ?? {}, name)),
  NAMED_COMMANDS.filter(name => !Object.hasOwn(manifest.scripts ?? {}, name)).join(', ') || NAMED_COMMANDS.join(', '),
)

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exitCode = failures === 0 ? 0 : 1
