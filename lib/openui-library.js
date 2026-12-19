/**
 * The fixed OpenUI component library shared by the Host prompt generator and
 * the Client renderer. There is one component, `Canvas`, whose props carry the
 * whole structured explanation, so the model only has to fill data fields and
 * the Client always draws our fixed interactive canvas for it.
 */
import { z } from 'zod'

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
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema).optional(),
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

const diagramSchema = z.object({
  title: z.string(),
  caption: z.string().optional(),
  layers: z.array(layerSchema),
})

/** Build the OpenUI library with the provided OpenUI builder functions. */
export function buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent }) {
  const Canvas = defineComponent({
    name: 'Canvas',
    description: 'An interactive illustrated explanation canvas. It holds one or more diagrams (each diagram is a titled figure with its own switchable layers of nodes and edges), an optional comparison table, and key-point cards. Use it for any educational or explanatory answer.',
    props: z.object({
      title: z.string(),
      // `diagrams` is required and placed second so the model never needs a
      // `null` placeholder to reach it.
      diagrams: z.array(diagramSchema),
      subtitle: z.string().optional(),
      table: tableSchema.optional(),
      cards: z.array(cardSchema).optional(),
    }),
    component: canvasComponent,
  })
  return createLibrary({
    id: 'dsh-conversation-visually',
    root: 'Canvas',
    components: [Canvas],
  })
}

/**
 * `inlineMode` is deliberately NOT enabled: its generated section tells the
 * model to "respond with plain text" when asked "what is this?"/"explain",
 * which is exactly our use case, and it assumes an existing dashboard being
 * edited. `preamble` instead states the real contract: prose first, then one
 * fenced program at the end.
 */
export const promptOptions = {
  preamble: [
    '回答分两部分：代码块外面写讲解文字，代码块里面只写 openui-lang 程序。',
  ].join('\n'),
  examples: [
    [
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
    ].join('\n'),
  ],
  additionalRules: [
    '每张 diagram 是一张独立的图，用 layers 表达同一张图的不同视角，不要重复同一张图。',
    'diagrams 给 1-3 张；每张图的 layers 给 1-6 个，每层 3-8 个节点（id, label, group, desc）和连线（from, to, label）。',
    '节点 id 在所属图层内唯一且有意义；连线的 from/to 只能引用同一图层内的节点，不可跨图层引用。',
    '跳过中间的可选参数时，每个空位写 null 占位：例如只填 cards 时写 Canvas("标题", diagrams, null, null, cards)。',
    'table 和 cards 可选；cards 给 3-6 个要点，tone 可取 blue/green/amber/violet/slate。',
  ],
}

/**
 * Post-process a generated OpenUI prompt for this bundle.
 *
 * `lang-core` always appends two sections we do not want verbatim:
 * - "Important Rules" advises charts/forms, which this library does not have,
 *   so it would push the model toward inventing unknown components.
 * - "Hoisting & Streaming" spends a long paragraph on progressive reveal; the
 *   only instruction the model needs is "write root first".
 * Both are replaced with one short block. The section headings are stable
 * across lang-core 1.x; if a future version renames them the replacements
 * simply do not match, and `verify.mjs` reports the prompt as too long.
 */
export function trimGeneratedPrompt(prompt) {
  let out = prompt

  // Drop the misleading component-advice block (heading plus its bullet) and
  // the duplicated verification list.
  out = out.replace(/## Important Rules\s*\n(?:-\s[^\n]*\n?)*/, '')
  out = out.replace(/## Final Verification[\s\S]*?(?=\n- |\n## |$)/, '')
  // Belt and braces: this advice is wrong for a single-component library.
  out = out.replace(/^-\s*Choose components that best represent the content[^\n]*\n?/m, '')

  // Compress the hoisting/streaming lecture to the one rule that matters.
  out = out.replace(
    /## Hoisting & Streaming \(CRITICAL\)[\s\S]*?(?=\n## |\n- |$)/,
    [
      '## 书写顺序',
      'openui-lang 支持先引用后定义，因此第一行先写 `root = Canvas(...)`，界面结构会先出现，数据随后填充。',
      '',
    ].join('\n'),
  )

  // Collapse the blank runs the removals leave behind.
  out = out.replace(/\n{3,}/g, '\n\n')
  return out.trim()
}

/** Generate the model-facing prompt for this library. */
export function buildPrompt({ generateSystemPrompt, library }) {
  const raw = generateSystemPrompt({ library: library.toSpec(), promptOptions })
  return trimGeneratedPrompt(raw)
}
