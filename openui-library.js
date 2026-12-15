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
    id: 'conversation-visually',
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
    '你可以用 openui-lang 把内容画出来。普通文字照常写，```openui-lang 代码块会被渲染成可交互画布，代码块之外是普通文字。',
    '是否画、画几块，按内容需要决定。不要在代码块之外重复正文，也不要在代码块里写解释性文字。',
  ].join('\n'),
  examples: [
    [
      '示例（先文字，后代码块）：',
      '数据中台是把分散数据治理成可复用资产、再以服务供给前台的机制。',
      '```openui-lang',
      'root = Canvas("什么是数据中台", diagrams, "一次沉淀、多处复用", table, cards)',
      'diagrams = [d1, d2]',
      'd1 = {"title": "总体架构", "caption": "从数据源到服务共享的链路", "layers": [l1, l2]}',
      'l1 = {"id": "overview", "name": "分层视图", "summary": "四层链路", "nodes": [{"id": "src", "label": "业务数据源", "group": "blue", "desc": "分散在各业务系统的数据"}, {"id": "asset", "label": "资产沉淀", "group": "violet", "desc": "治理建模形成资产"}, {"id": "serve", "label": "服务共享", "group": "amber", "desc": "以服务供给前台"}], "edges": [{"from": "src", "to": "asset", "label": "治理"}, {"from": "asset", "to": "serve", "label": "服务化"}]}',
      'l2 = {"id": "value", "name": "价值视图", "summary": "解决重复造轮子", "nodes": [{"id": "reuse", "label": "复用", "group": "blue", "desc": "同一资产多处复用"}, {"id": "consistent", "label": "口径一致", "group": "green", "desc": "统一指标口径"}], "edges": [{"from": "reuse", "to": "consistent"}]}',
      'd2 = {"title": "组织与职责", "caption": "中台需要组织机制配合", "layers": [l3]}',
      'l3 = {"id": "org", "name": "协作关系", "nodes": [{"id": "biz", "label": "业务方", "group": "blue", "desc": "提出数据需求"}, {"id": "mid", "label": "中台团队", "group": "green", "desc": "建设并运营资产"}, {"id": "gov", "label": "数据治理", "group": "violet", "desc": "制定口径与标准"}], "edges": [{"from": "biz", "to": "mid", "label": "需求"}, {"from": "gov", "to": "mid", "label": "规范"}]}',
      'table = {"columns": ["维度", "数据中台", "传统项目"], "rows": [["数据归属", "组织资产", "散落在项目"], ["口径治理", "统一口径", "各自定义"]]}',
      'cards = [{"title": "本质", "body": "一套资产复用机制，不是单个数据库", "tone": "blue"}, {"title": "前提", "body": "有跨业务线复用诉求时才值得建", "tone": "amber"}]',
      '```',
      '每张图都有独立的图层按钮，点击节点可查看细节。',
    ].join('\n'),
  ],
  additionalRules: [
    'Canvas 用于教育/解释类内容；执行类任务（写代码、改文件、跑命令）不需要它。',
    '每个代码块独立渲染。',
    '第一行必须是 root = Canvas(...)；随后定义每个被引用的变量，所有定义都要能从 root 到达。',
    'Canvas 的第二个参数是 diagrams（必填数组）。每张图是一个 {title, caption?, layers} 对象，代表一张独立的图。',
    'diagrams 给 1-3 张；每张图的 layers 给 1-6 个，每层 3-8 个节点（id, label, group, desc）和连线（from, to, label）。',
    '节点 id 在整份程序内唯一且有意义；同图各图层展示不同视角，不要重复同一张图。',
    '参数按位置传递。若要从中间跳过可选参数去填后面的参数，每个被跳过的槽位都要写 null 占位：例如只填 cards 时要写 Canvas("标题", diagrams, null, null, cards)；省略末尾参数则无需占位。',
    '能提升理解时填写 table 和 cards（3-6 个要点，tone 取 blue/green/amber/violet）。',
    '所有文字使用用户提问的语言；字符串内优先用中文引号「」，避免英文双引号破坏转义。',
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
