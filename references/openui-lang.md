# OpenUI Lang 语法与 Canvas 组件规范

本文件由插件构建脚本根据 `@openuidev/lang-core@1.3.0` 生成，描述该版本接受的 OpenUI Lang 语法与本插件的 `Canvas` 组件签名。**升级 OpenUI 依赖后请重新生成并验证本文件**（见文末）。

你可以用 openui-lang 把内容画出来。普通文字照常写，```openui-lang 代码块会被渲染成可交互画布，代码块之外是普通文字。
是否画、画几块，按内容需要决定。不要在代码块之外重复正文，也不要在代码块里写解释性文字。

## Syntax Rules

1. Each statement is on its own line: `identifier = Expression`
2. `root` is the entry point — every program must define `root = Canvas(...)`
3. Expressions are: strings ("..."), numbers, booleans (true/false), null, arrays ([...]), objects ({...}), or component calls TypeName(arg1, arg2, ...)
4. Use references for readability: define `name = ...` on one line, then use `name` later
5. EVERY variable (except root) MUST be referenced by at least one other variable. Unreferenced variables are silently dropped and will NOT render. Always include defined variables in their parent's children/items array.
6. Arguments are POSITIONAL (order matters, not names). Write `SomeComp([children], "row", "l")` NOT `SomeComp([children], direction: "row", gap: "l")` — colon syntax is NOT supported and silently breaks
7. Optional arguments can be omitted from the end
- Strings use double quotes with backslash escaping

## Component Signatures

Arguments marked with ? are optional. Sub-components can be inline or referenced; prefer references for better streaming.

Canvas(title: string, diagrams: {title: string, caption?: string, layers: {id: string, name: string, summary?: string, nodes: {id: string, label: string, group?: string, desc?: string}[], edges?: {from: string, to: string, label?: string}[]}[]}[], subtitle?: string, table?: {columns: string[], rows: string[][]}, cards?: {title: string, body: string, tone?: string}[]) — An interactive illustrated explanation canvas. It holds one or more diagrams (each diagram is a titled figure with its own switchable layers of nodes and edges), an optional comparison table, and key-point cards. Use it for any educational or explanatory answer.

## 书写顺序
openui-lang 支持先引用后定义，因此第一行先写 `root = Canvas(...)`，界面结构会先出现，数据随后填充。

## Examples

示例（先文字，后代码块）：
数据中台是把分散数据治理成可复用资产、再以服务供给前台的机制。
```openui-lang
root = Canvas("什么是数据中台", diagrams, "一次沉淀、多处复用", table, cards)
diagrams = [d1, d2]
d1 = {"title": "总体架构", "caption": "从数据源到服务共享的链路", "layers": [l1, l2]}
l1 = {"id": "overview", "name": "分层视图", "summary": "四层链路", "nodes": [{"id": "src", "label": "业务数据源", "group": "blue", "desc": "分散在各业务系统的数据"}, {"id": "asset", "label": "资产沉淀", "group": "violet", "desc": "治理建模形成资产"}, {"id": "serve", "label": "服务共享", "group": "amber", "desc": "以服务供给前台"}], "edges": [{"from": "src", "to": "asset", "label": "治理"}, {"from": "asset", "to": "serve", "label": "服务化"}]}
l2 = {"id": "value", "name": "价值视图", "summary": "解决重复造轮子", "nodes": [{"id": "reuse", "label": "复用", "group": "blue", "desc": "同一资产多处复用"}, {"id": "consistent", "label": "口径一致", "group": "green", "desc": "统一指标口径"}], "edges": [{"from": "reuse", "to": "consistent"}]}
d2 = {"title": "组织与职责", "caption": "中台需要组织机制配合", "layers": [l3]}
l3 = {"id": "org", "name": "协作关系", "nodes": [{"id": "biz", "label": "业务方", "group": "blue", "desc": "提出数据需求"}, {"id": "mid", "label": "中台团队", "group": "green", "desc": "建设并运营资产"}, {"id": "gov", "label": "数据治理", "group": "violet", "desc": "制定口径与标准"}], "edges": [{"from": "biz", "to": "mid", "label": "需求"}, {"from": "gov", "to": "mid", "label": "规范"}]}
table = {"columns": ["维度", "数据中台", "传统项目"], "rows": [["数据归属", "组织资产", "散落在项目"], ["口径治理", "统一口径", "各自定义"]]}
cards = [{"title": "本质", "body": "一套资产复用机制，不是单个数据库", "tone": "blue"}, {"title": "前提", "body": "有跨业务线复用诉求时才值得建", "tone": "amber"}]
```
每张图都有独立的图层按钮，点击节点可查看细节。

## 本插件的额外要求

- Canvas 用于教育/解释类内容；执行类任务（写代码、改文件、跑命令）不需要它。
- 每个代码块独立渲染。
- 第一行必须是 root = Canvas(...)；随后定义每个被引用的变量，所有定义都要能从 root 到达。
- Canvas 的第二个参数是 diagrams（必填数组）。每张图是一个 {title, caption?, layers} 对象，代表一张独立的图。
- diagrams 给 1-3 张；每张图的 layers 给 1-6 个，每层 3-8 个节点（id, label, group, desc）和连线（from, to, label）。
- 节点 id 在整份程序内唯一且有意义；同图各图层展示不同视角，不要重复同一张图。
- 参数按位置传递。若要从中间跳过可选参数去填后面的参数，每个被跳过的槽位都要写 null 占位：例如只填 cards 时要写 Canvas("标题", diagrams, null, null, cards)；省略末尾参数则无需占位。
- 能提升理解时填写 table 和 cards（3-6 个要点，tone 取 blue/green/amber/violet）。
- 所有文字使用用户提问的语言；字符串内优先用中文引号「」，避免英文双引号破坏转义。

## 如何更新本文件

升级 `@openuidev/lang-core` 或修改 `Canvas` 组件后，在插件源码目录运行：

```bash
npm run build:reference
npm run verify
```

`verify` 会使用同一生成函数比较完整文档；内容过期或上游提示词结构无法识别时都会失败，此时需要检查生成适配代码。
