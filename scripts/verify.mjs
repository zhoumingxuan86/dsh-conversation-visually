/**
 * Regression checks for the dsh-conversation-visually bundle.
 * Run with `npm run verify` after `npm run build`.
 *
 * The Client source spans several modules, so the checks that inspect source
 * text read the concatenation of all of them: a check about behaviour should not
 * fail merely because a component moved to another file.
 */
import { defineComponent, createLibrary, createParser, evaluateRoot } from '@openuidev/lang-core'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRequire } from 'node:module'
import { buildOpenUILibrary } from '../src/host/openui-library.js'
import { createReferenceDocument } from './reference-document.mjs'
import { buildClientBundle, buildReferenceDocument } from './build.mjs'
import { CANVAS_ISSUES, calculateEdgeEndpoints, normalizeCanvasProps } from '../src/host/canvas-data.js'
import { LAYOUTS, LAYOUT_NAMES, MAX_LAYOUT_HEIGHT, MAX_NODES_PER_LAYER, MIN_CANVAS_WIDTH, computeLayout, describeLayouts } from '../src/host/layouts.js'
import { SKILL_RESOURCE_BASE, SKILL_RESOURCE_PATH } from '../src/host/index.js'
import { recordFenceErrors, resolveFenceError } from '../src/client/fence-state.js'
import { ISSUE_MESSAGE_KEYS } from '../src/client/messages.js'
import { toneAccent } from '../src/client/styles.js'

let failures = 0

function group(title) {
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
const { document: expectedReference, langCoreVersion } = buildReferenceDocument()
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
check(
  'client measures the container to lay out diagrams at its width',
  clientSource.includes('ResizeObserver') && clientSource.includes('useAvailableWidth') && clientSource.includes('MIN_CANVAS_WIDTH'),
)
check('client keeps internal scrolling when the drawing exceeds the panel', clientSource.includes("overflowX: 'auto'") && clientSource.includes('minWidth: width'))
check('client sizes the drawing from its geometry', clientSource.includes('height={height}'))
check('client keeps accessible roles for diagram interactions', ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'role="alert"', 'role="note"'].every(attribute => clientSource.includes(attribute)))
check('interactive nodes respond to Enter and space', clientSource.includes("event.key !== 'Enter'") && clientSource.includes("event.key !== ' '"))
check('unknown and inherited tone names use the default accent', ['constructor', '__proto__', 'toString', 'unknown'].every(tone => toneAccent(tone) === toneAccent('blue')))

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
const selfEdge = normalizeCanvasProps({
  title: '自环',
  diagrams: [{ title: '图', layers: [{ id: 'l', name: '层', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'a' }] }] }],
})
check('an invisible self edge is removed and reported', selfEdge.diagrams[0].layers[0].edges.length === 0 && selfEdge.issues.join(',') === CANVAS_ISSUES.INVALID_EDGE)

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
// A `spine` badge and its rail travel together.
check(
  'a spine badge always comes with a rail',
  LAYOUTS.every(layout => layout.badge !== 'spine' || layout.rail === true),
  LAYOUTS.filter(layout => layout.badge === 'spine').map(layout => layout.name).join(', ') || 'none',
)
check(
  'node numbers appear only on the timeline rail',
  LAYOUTS.every(layout => layout.badge === undefined || layout.badge === 'spine')
    && LAYOUTS.some(layout => layout.badge === 'spine'),
)
const maxLayerNodes = Array.from(
  { length: MAX_NODES_PER_LAYER },
  (_, index) => ({ id: `n${index}`, label: `N${index}` }),
)
check(
  'geometry follows the supplied canvas width',
  LAYOUT_NAMES.every(name => {
    const narrow = computeLayout(name, maxLayerNodes, [], MIN_CANVAS_WIDTH)
    const wide = computeLayout(name, maxLayerNodes, [], 1200)
    return wide.width >= narrow.width
      && wide.boxes.every(box => box.x + box.width / 2 <= wide.width + 0.001)
  }),
  LAYOUT_NAMES.map(name => `${name}:${computeLayout(name, maxLayerNodes, [], 1200).width}`).join(', '),
)
check(
  'a wider canvas centres the cycle ring at its own size',
  (() => {
    const narrow = computeLayout('cycle', maxLayerNodes, [], MIN_CANVAS_WIDTH)
    const wide = computeLayout('cycle', maxLayerNodes, [], 1200)
    const center = wide.boxes.reduce((sum, box) => sum + box.x, 0) / wide.boxes.length
    return wide.height === narrow.height && Math.abs(center - wide.width / 2) < 0.001
  })(),
)
check(
  'the tallest layout fits the drawing area without scaling',
  LAYOUT_NAMES.every(name => computeLayout(name, maxLayerNodes).height <= MAX_LAYOUT_HEIGHT),
  `MAX_LAYOUT_HEIGHT ${MAX_LAYOUT_HEIGHT}`,
)

// Flow boxes sit in one row, and a connection label is centred in the gap
// between its two boxes. The gap therefore has to follow the label's estimated
// width, not a fixed constant, or longer labels disappear under the boxes.
const flowNodes = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id.toUpperCase() }))
const flowGapAfter = (geometry, index) => geometry.boxes[index + 1].x - geometry.boxes[index].x - geometry.boxWidth
const bareFlow = computeLayout('flow', flowNodes, [])
const labelledFlow = computeLayout('flow', flowNodes, [
  { from: 'a', to: 'b', label: '确定采什么' },
  { from: 'b', to: 'c', label: '数据' },
  { from: 'c', to: 'd', label: 'API' },
])
check(
  'flow baseline gap stays at its minimum without labels',
  flowGapAfter(bareFlow, 0) === 34 && flowGapAfter(bareFlow, 1) === 34 && flowGapAfter(bareFlow, 2) === 34,
  [0, 1, 2].map(index => flowGapAfter(bareFlow, index)).join(', '),
)
check(
  'flow gap grows with the edge label it must hold',
  flowGapAfter(labelledFlow, 0) > flowGapAfter(labelledFlow, 1)
    && flowGapAfter(labelledFlow, 1) > flowGapAfter(labelledFlow, 2)
    && flowGapAfter(labelledFlow, 2) >= 34,
  [0, 1, 2].map(index => flowGapAfter(labelledFlow, index)).join(', '),
)
const longLabelFlow = computeLayout('flow', flowNodes, [{ from: 'a', to: 'b', label: '确定采集哪些数据' }])
const mediumLabelFlow = computeLayout('flow', flowNodes, [{ from: 'a', to: 'b', label: '确定采什么' }])
check(
  'a longer label widens only its own flow gap',
  flowGapAfter(longLabelFlow, 0) > flowGapAfter(mediumLabelFlow, 0)
    && flowGapAfter(longLabelFlow, 1) === 34
    && flowGapAfter(longLabelFlow, 2) === 34,
  [0, 1, 2].map(index => flowGapAfter(longLabelFlow, index)).join(', '),
)
check(
  'a narrow panel keeps the intrinsic flow width so it can scroll at 1:1',
  computeLayout('flow', flowNodes, [], MIN_CANVAS_WIDTH).width > MIN_CANVAS_WIDTH,
  `${computeLayout('flow', flowNodes, [], MIN_CANVAS_WIDTH).width} > ${MIN_CANVAS_WIDTH}`,
)

// Cycle boxes are axis-aligned rectangles on a ring. Their spacing must be
// derived from the node count: with seven or eight nodes a fixed small canvas
// makes the top and bottom neighbours overlap each other.
const boxesOverlap = (a, b) => {
  const overlapX = Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2)
  const overlapY = Math.min(a.y + a.height / 2, b.y + b.height / 2) - Math.max(a.y - a.height / 2, b.y - b.height / 2)
  return overlapX > 0.001 && overlapY > 0.001
}
const cycleCounts = Array.from({ length: MAX_NODES_PER_LAYER }, (_, index) => index + 1)
const cycleGeometries = cycleCounts.map(count => ({
  count,
  geometry: computeLayout('cycle', Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `节点${index + 1}` }))),
}))
check(
  'cycle boxes never overlap at any node count',
  cycleGeometries.every(({ geometry }) => geometry.boxes.every((box, index, boxes) =>
    boxes.slice(index + 1).every(other => !boxesOverlap(box, other)))),
  cycleGeometries.map(({ count, geometry }) => `${count}:${geometry.width}`).join(', '),
)
check(
  'cycle boxes stay inside the drawing square',
  cycleGeometries.every(({ geometry }) => geometry.boxes.every(box =>
    box.x - box.width / 2 >= -0.001
    && box.y - box.height / 2 >= -0.001
    && box.x + box.width / 2 <= geometry.width + 0.001
    && box.y + box.height / 2 <= geometry.height + 0.001)),
)
check(
  'cycle canvas grows as nodes crowd the ring',
  cycleGeometries.every(({ geometry }, index, all) => index === 0 || geometry.height >= all[index - 1].geometry.height)
    && cycleGeometries[MAX_NODES_PER_LAYER - 1].geometry.height > cycleGeometries[MAX_NODES_PER_LAYER - 3].geometry.height,
  cycleGeometries.map(({ count, geometry }) => `${count}:${geometry.height}`).join(', '),
)

check(
  'no layout places a box outside its drawing area',
  LAYOUT_NAMES.every(name => {
    const geometry = computeLayout(name, maxLayerNodes)
    return geometry.boxes.every(box =>
      box.x - box.width / 2 >= -0.001
      && box.y - box.height / 2 >= -0.001
      && box.x + box.width / 2 <= geometry.width + 0.001
      && box.y + box.height / 2 <= geometry.height + 0.001)
  }),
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
const collidingA = { source: 'a', code: 'b:c', message: 'd' }
const collidingB = { source: 'a:b', code: 'c', message: 'd' }
const collidingReport = recordFenceErrors(null, 'code', [collidingA])
check('error comparison preserves field boundaries', recordFenceErrors(collidingReport, 'code', [collidingB]).errors[0] === collidingB)
const mutableErrors = [parserError]
const snapshot = recordFenceErrors(null, 'code', mutableErrors)
mutableErrors[0] = null
check('error reports snapshot the input array', snapshot.errors[0] === parserError)
let recoveredReport
try {
  recoveredReport = recordFenceErrors({ code: 'code' }, 'code', [parserError])
} catch {}
check('a malformed previous report is replaced without throwing', recoveredReport?.errors[0] === parserError)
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
const layerTabTags = [...tabbed.matchAll(/<button\b[^>]*\brole="tab"[^>]*>/g)].map(match => match[0])
const tabStops = layerTabTags.filter(tag => /\btabindex="0"/.test(tag))
const selectedTabs = layerTabTags.filter(tag => /\baria-selected="true"/.test(tag))
check(
  'only the selected layer tab is in the tab order',
  layerTabTags.length === 2 && tabStops.length === 1 && selectedTabs.length === 1 && tabStops[0] === selectedTabs[0],
  layerTabTags.join(' | '),
)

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
const expectedLibModules = [...readdirSync('src/host').filter(file => file.endsWith('.js')), 'client.js'].sort()
const actualLibModules = readdirSync('lib').filter(file => file.endsWith('.js')).sort()
check(
  'built JavaScript modules exactly mirror the runtime sources',
  JSON.stringify(actualLibModules) === JSON.stringify(expectedLibModules),
  actualLibModules.join(', '),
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
check('package README provides the detail-page fallback', existsSync('README.md') && read('README.md').includes('解析或渲染失败时'))
check(
  'development docs list only files that exist',
  [...read('docs/DEVELOPMENT.md').matchAll(/^\s{2}([a-z-]+\.(?:jsx?|mjs))/gm)]
    .map(match => match[1])
    .every(file => ['src/client', 'src/host', 'lib', 'scripts'].some(dir => existsSync(`${dir}/${file}`))),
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
