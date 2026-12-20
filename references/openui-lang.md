# OpenUI Lang 语法与 Canvas 组件规范

生成自 `@openuidev/lang-core@1.3.0`。

回答分两部分：代码块外面写讲解文字，代码块里面只写 openui-lang 程序。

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

Canvas(title: string, diagrams: {title: string, caption?: string, layers: {id: string, name: string, summary?: string, layout?: "grid" | "flow" | "stack" | "cycle" | "timeline", nodes: {id: string, label: string, group?: string, desc?: string}[], edges?: {from: string, to: string, label?: string}[]}[]}[], subtitle?: string, table?: {columns: string[], rows: string[][]}, cards?: {title: string, body: string, tone?: string}[]) — An interactive illustrated explanation canvas. It holds one or more diagrams (each diagram is a titled figure with its own switchable layers of nodes and edges), an optional comparison table, and key-point cards. Use it for any educational or explanatory answer.

## 书写顺序
openui-lang 支持先引用后定义，因此第一行先写 `root = Canvas(...)`，界面结构会先出现，数据随后填充。

## Examples

示例（先文字，后代码块）：
数据中台把分散数据治理成可复用资产，再以服务供给前台。
```openui-lang
root = Canvas("什么是数据中台", diagrams, "一次沉淀、多处复用", table, cards)
diagrams = [d1]
d1 = {"title": "总体架构", "layers": [l1]}
l1 = {"id": "flow", "name": "链路视图", "nodes": [{"id": "src", "label": "数据源", "group": "blue"}, {"id": "serve", "label": "服务层", "group": "amber", "desc": "以服务供给前台"}], "edges": [{"from": "src", "to": "serve", "label": "治理"}]}
table = {"columns": ["维度", "中台"], "rows": [["数据归属", "组织资产"]]}
cards = [{"title": "本质", "body": "资产复用机制", "tone": "blue"}]
```

## Canvas 使用要求

- 每张 diagram 是一张独立的图，用 layers 表达同一张图的不同视角，不要重复同一张图。
- diagrams 给 1-3 张；每张图的 layers 给 1-6 个，每层 3-8 个节点（id, label, group, desc）和连线（from, to, label）。
- 每层用 layout 指定形态，省略时为 grid。
- layout 取值：grid 表示没有明确方向的关系网；flow 表示从左到右的步骤或数据流；stack 表示自上而下的分层或包含关系；cycle 表示闭环循环；timeline 表示时间或阶段推进。
- edges 只在 grid、flow 下画箭头；stack、cycle、timeline 靠排列本身表达顺序。
- 节点 id 在所属图层内唯一且有意义；连线的 from/to 只能引用同一图层内的节点，不可跨图层引用。
- 跳过中间的可选参数时，每个空位写 null 占位：例如只填 cards 时写 Canvas("标题", diagrams, null, null, cards)。
- table 和 cards 可选；cards 给 3-6 个要点，tone 可取 blue/green/amber/violet/slate。
