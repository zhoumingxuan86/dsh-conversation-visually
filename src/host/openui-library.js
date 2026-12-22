/**
 * The fixed OpenUI component library shared by the Host prompt generator and
 * the Client renderer. There is one component, `Canvas`, whose props carry the
 * whole structured explanation, so the model only has to fill data fields and
 * the Client always draws our fixed interactive canvas for it.
 */
import { z } from 'zod'
import { LAYOUT_NAMES, MAX_NODES_PER_LAYER, describeLayouts } from './layouts.js'

const nodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  group: z.string().optional(),
  desc: z.string().optional(),
})

const edgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string().optional(),
})

const layerSchema = z.object({
  id: z.string(),
  name: z.string(),
  summary: z.string().optional(),
  // Optional: an omitted layout resolves to the default shape.
  layout: z.enum(LAYOUT_NAMES).optional(),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema).optional(),
})

const diagramSchema = z.object({
  title: z.string(),
  caption: z.string().optional(),
  layers: z.array(layerSchema),
})

const tableSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.string())),
})

const cardSchema = z.object({
  title: z.string(),
  body: z.string(),
  tone: z.string().optional(),
})

const canvasPropsSchema = z.object({
  title: z.string(),
  // `diagrams` is required and placed second, so the model reaches it without a
  // `null` placeholder.
  diagrams: z.array(diagramSchema),
  subtitle: z.string().optional(),
  table: tableSchema.optional(),
  cards: z.array(cardSchema).optional(),
})

/** Build the OpenUI library with the provided OpenUI builder functions. */
export function buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent }) {
  const Canvas = defineComponent({
    name: 'Canvas',
    description: 'An interactive illustrated explanation canvas. It holds one or more diagrams (each diagram is a titled figure with its own switchable layers of nodes and edges), an optional comparison table, and key-point cards. Use it for any educational or explanatory answer.',
    props: canvasPropsSchema,
    component: canvasComponent,
  })
  return createLibrary({
    id: 'dsh-conversation-visually',
    root: 'Canvas',
    components: [Canvas],
  })
}

const EXAMPLE = [
  '示例（先文字，后代码块）：',
  '数据中台把分散数据治理成可复用资产，再以服务供给前台。',
  '```openui-lang',
  'root = Canvas("什么是数据中台", diagrams, "一次沉淀、多处复用", table, cards)',
  'diagrams = [d1]',
  'd1 = {"title": "总体架构", "layers": [l1]}',
  'l1 = {"id": "flow", "name": "链路视图", "nodes": [{"id": "src", "label": "数据源", "group": "blue"}, {"id": "serve", "label": "服务层", "group": "amber", "desc": "以服务供给前台"}], "edges": [{"from": "src", "to": "serve", "label": "治理"}]}',
  'table = {"columns": ["维度", "中台"], "rows": [["数据归属", "组织资产"]]}',
  'cards = [{"title": "本质", "body": "资产复用机制", "tone": "blue"}]',
  '```',
].join('\n')

/**
 * Prompt options for the generator.
 *
 * `inlineMode` stays off: its generated section tells the model to answer in
 * plain text for "what is this?"/"explain" requests and assumes an existing
 * dashboard is being edited. `preamble` keeps explanatory prose outside the
 * fenced OpenUI programs.
 */
export const promptOptions = {
  preamble: '回答分两部分：代码块外面写讲解文字，代码块里面只写 openui-lang 程序。',
  examples: [EXAMPLE],
  additionalRules: [
    '每张 diagram 是一张独立的图，用 layers 表达同一张图的不同视角。',
    `diagrams 给 1-3 张；每张图的 layers 给 1-6 个，每层 3-${MAX_NODES_PER_LAYER} 个节点（id, label, group, desc）和连线（from, to, label）。`,
    ...describeLayouts(),
    '节点 id 在所属图层内唯一且有意义；连线的 from/to 只能引用同一图层内的节点，不可跨图层引用。',
    '跳过中间的可选参数时，每个空位写 null 占位：例如只填 cards 时写 Canvas("标题", diagrams, null, null, cards)。',
    'table 和 cards 可选；cards 给 3-6 个要点，tone 可取 blue/green/amber/violet/slate。',
  ],
}

/**
 * Post-processing rules for the generated prompt, applied in order.
 *
 * `lang-core` emits two sections this library replaces:
 * - "Important Rules" advises charts and forms, which this library does not
 *   provide, and would steer the model toward unknown components.
 * - "Hoisting & Streaming" explains progressive reveal at length; the single
 *   rule the model needs is "write root first".
 * The headings are matched literally, so a rename upstream leaves the section
 * in place and `scripts/verify.mjs` reports the prompt as too long.
 */
const PROMPT_TRIMS = [
  // The component-advice block, heading plus its bullets.
  [/## Important Rules\s*\n(?:-\s[^\n]*\n?)*/g, ''],
  // The duplicated verification list.
  [/## Final Verification[\s\S]*?(?=\n- |\n## |$)/g, ''],
  // A stray copy of the component-advice bullet outside its section.
  [/^-\s*Choose components that best represent the content[^\n]*\n?/gm, ''],
  // The hoisting/streaming section, replaced by the one rule that matters.
  [
    /## Hoisting & Streaming \(CRITICAL\)[\s\S]*?(?=\n## |\n- |$)/g,
    [
      '## 书写顺序',
      'openui-lang 支持先引用后定义，因此第一行先写 `root = Canvas(...)`，界面结构会先出现，数据随后填充。',
      '',
    ].join('\n'),
  ],
]

/** Post-process a generated OpenUI prompt for this bundle. */
export function trimGeneratedPrompt(prompt) {
  const trimmed = PROMPT_TRIMS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), prompt)
  // Collapse the blank runs the removals leave behind.
  return trimmed.replace(/\n{3,}/g, '\n\n').trim()
}

/** Generate the model-facing prompt for this library. */
export function buildPrompt({ generateSystemPrompt, library }) {
  return trimGeneratedPrompt(generateSystemPrompt({ library: library.toSpec(), promptOptions }))
}
