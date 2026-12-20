/**
 * Layout definitions for one diagram layer.
 *
 * Geometry, drawing hints and the prompt hint live in one table, so the schema
 * enum, the normalizer, the prompt text and the renderer read the same source.
 */

/** Drawing width shared by every layout, in SVG units. */
const WIDTH = 760

/** Boxes are centred on (x, y); the renderer draws the rect around that point. */
const box = (node, x, y, width, height) => ({ node, x, y, width, height })

/**
 * Ordered as the prompt introduces them: the default first, then the shapes
 * that carry a more specific meaning.
 *
 * Fields besides `name` and `hint` describe how the renderer decorates the
 * layout:
 * - `edges` — draw arrows between nodes; shapes whose arrangement already
 *   conveys order leave them off.
 * - `badge` — where to number each node: `corner` above its box, `spine` on the
 *   rail, or omitted for no numbering.
 * - `rail` — draw a vertical rule through the nodes, one dot per node.
 * - `ring` — draw a faint circle behind the nodes to show the loop.
 * - `labelAlign` / `cornerRadius` — text placement and box shape.
 */
export const LAYOUTS = Object.freeze([
  {
    name: 'grid',
    hint: '没有明确方向的关系网',
    edges: true,
    cornerRadius: 10,
    geometry(nodes) {
      const count = Math.max(1, nodes.length)
      const columnCount = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(count))))
      const rowCount = Math.max(1, Math.ceil(count / columnCount))
      const height = Math.max(220, Math.min(360, 110 * Math.max(1, Math.ceil(count / 3))))
      const cellWidth = WIDTH / columnCount
      const cellHeight = height / rowCount
      const boxWidth = Math.min(150, cellWidth - 24)
      const boxHeight = Math.min(62, cellHeight - 22)
      const boxes = nodes.map((node, index) => box(
        node,
        (index % columnCount) * cellWidth + cellWidth / 2,
        Math.floor(index / columnCount) * cellHeight + cellHeight / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width: WIDTH, height, boxWidth, boxHeight }
    },
  },
  {
    name: 'flow',
    hint: '从左到右的步骤或数据流',
    edges: true,
    badge: 'corner',
    cornerRadius: 10,
    geometry(nodes) {
      const count = Math.max(1, nodes.length)
      const gap = 34
      const height = 200
      const boxWidth = Math.max(160, Math.min(190, (WIDTH - gap * (count - 1)) / count))
      const boxHeight = 58
      const rowWidth = boxWidth * count + gap * (count - 1)
      const width = Math.max(WIDTH, rowWidth)
      const startX = (width - rowWidth) / 2
      const boxes = nodes.map((node, index) => box(
        node,
        startX + index * (boxWidth + gap) + boxWidth / 2,
        height / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width, height, boxWidth, boxHeight }
    },
  },
  {
    name: 'stack',
    hint: '自上而下的分层或包含关系',
    edges: false,
    labelAlign: 'start',
    cornerRadius: 6,
    geometry(nodes) {
      const count = Math.max(1, nodes.length)
      const gap = 14
      const boxWidth = WIDTH - 40
      const boxHeight = 46
      const stackHeight = count * boxHeight + gap * (count - 1)
      const height = Math.max(200, stackHeight + 30)
      const startY = (height - stackHeight) / 2
      const boxes = nodes.map((node, index) => box(
        node,
        WIDTH / 2,
        startY + index * (boxHeight + gap) + boxHeight / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width: WIDTH, height, boxWidth, boxHeight }
    },
  },
  {
    name: 'cycle',
    hint: '闭环循环',
    edges: false,
    ring: true,
    cornerRadius: 10,
    geometry(nodes) {
      const count = Math.max(1, nodes.length)
      const size = Math.max(260, Math.min(360, 70 * count))
      const radius = size / 2 - 58
      const boxWidth = Math.min(132, Math.max(84, radius * 0.86))
      const boxHeight = 50
      const boxes = nodes.map((node, index) => {
        // Start at twelve o'clock so three nodes form a readable triangle.
        const angle = (index / count) * Math.PI * 2 - Math.PI / 2
        return box(
          node,
          size / 2 + Math.cos(angle) * radius,
          size / 2 + Math.sin(angle) * radius,
          boxWidth,
          boxHeight,
        )
      })
      return { boxes, width: size, height: size, boxWidth, boxHeight, radius }
    },
  },
  {
    name: 'timeline',
    hint: '时间或阶段推进',
    edges: false,
    badge: 'spine',
    rail: true,
    cornerRadius: 10,
    geometry(nodes) {
      const count = Math.max(1, nodes.length)
      const rowHeight = 56
      const height = Math.max(200, count * rowHeight + 24)
      const boxWidth = WIDTH - 150
      const boxHeight = 42
      const spineX = 34
      const boxes = nodes.map((node, index) => box(
        node,
        spineX + 26 + boxWidth / 2,
        12 + index * rowHeight + rowHeight / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width: WIDTH, height, boxWidth, boxHeight, spineX }
    },
  },
])

export const DEFAULT_LAYOUT = 'grid'

const BY_NAME = new Map(LAYOUTS.map(layout => [layout.name, layout]))

export const LAYOUT_NAMES = Object.freeze([...BY_NAME.keys()])

/**
 * Accept a declared layout name.
 *
 * Case and surrounding space are forgiven because the model writes these by
 * hand. `BY_NAME` is a Map, so names inherited from `Object.prototype`
 * ("constructor", "toString") never resolve to a layout.
 */
export function normalizeLayout(value) {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return BY_NAME.has(name) ? name : DEFAULT_LAYOUT
}

/** The definition for a declared name. */
export function layoutDefinition(name) {
  return BY_NAME.get(normalizeLayout(name))
}

/** Lay out one layer. */
export function computeLayout(name, nodes) {
  return layoutDefinition(name).geometry(nodes)
}

/** Prompt bullets describing the layouts, derived from the table above. */
export function describeLayouts() {
  const namesWith = edges => LAYOUTS.filter(layout => layout.edges === edges).map(layout => layout.name).join('、')
  return [
    `每层用 layout 指定形态，省略时为 ${DEFAULT_LAYOUT}。`,
    `layout 取值：${LAYOUTS.map(({ name, hint }) => `${name} 表示${hint}`).join('；')}。`,
    `edges 只在 ${namesWith(true)} 下画箭头；${namesWith(false)} 靠排列本身表达顺序。`,
  ]
}

/**
 * Tallest drawing any layout produces for the largest layer the prompt allows
 * (eight nodes), so the SVG shows every layout without scaling labels down.
 */
const EIGHT_NODES = Array.from({ length: 8 }, (_, index) => ({ id: `n${index}`, label: `N${index}` }))

export const MAX_LAYOUT_HEIGHT = Math.ceil(Math.max(
  ...LAYOUTS.map(layout => layout.geometry(EIGHT_NODES).height),
))
