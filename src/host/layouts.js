/**
 * Layout definitions for one diagram layer.
 *
 * Geometry, drawing hints and the prompt hint live in one table, so the schema
 * enum, the normalizer, the prompt text and the renderer read the same source.
 */

/** Largest number of nodes a layer may contain; the prompt quotes this limit. */
export const MAX_NODES_PER_LAYER = 8

/** Drawing width used before the container has been measured, in SVG units. */
export const DEFAULT_CANVAS_WIDTH = 760

/** Smallest drawing width; narrower panels keep this width and scroll. */
export const MIN_CANVAS_WIDTH = 480

/** Boxes are centred on (x, y); the renderer draws the rect around that point. */
const box = (node, x, y, width, height) => ({ node, x, y, width, height })

const FLOW_GAP = 34
const FLOW_BOX_WIDTH = { min: 160, max: 190 }
const EDGE_LABEL_FONT_SIZE = 11
/** Clear space around a connection label, covering the arrow-head inset. */
const EDGE_LABEL_CLEARANCE = 24
const CYCLE_BOX = { width: 120, height: 50 }
const CYCLE_MIN_RADIUS = 72
/** Breathing room between the outermost boxes and the drawing edge. */
const CYCLE_EDGE_MARGIN = 12
/** Extra clearance beyond the box diagonal so neighbouring boxes never touch. */
const CYCLE_BOX_GAP = 2

/**
 * Estimated width of a connection label in SVG units. CJK and other
 * non-ASCII glyphs occupy roughly a full em; ASCII averages narrower.
 */
function estimateLabelWidth(label) {
  let em = 0
  for (const character of label) em += character.codePointAt(0) > 0x7f ? 1 : 0.62
  return Math.ceil(em * EDGE_LABEL_FONT_SIZE)
}

/**
 * Horizontal space needed between each pair of adjacent flow boxes.
 *
 * A label on a direct neighbour connection sits centred between the two boxes,
 * so the gap for that pair grows to hold it. Labels on edges that skip boxes
 * are not considered here: widening a gap cannot clear a label that lands on
 * an intermediate box.
 */
function flowGaps(nodes, edges) {
  const gapCount = Math.max(0, nodes.length - 1)
  const gaps = Array(gapCount).fill(FLOW_GAP)
  if (!Array.isArray(edges) || gapCount === 0) return gaps
  const indexById = new Map(nodes.map((node, index) => [node.id, index]))
  for (const edge of edges) {
    const label = typeof edge?.label === 'string' ? edge.label : ''
    if (!label.trim()) continue
    const from = indexById.get(edge.from)
    const to = indexById.get(edge.to)
    if (from === undefined || to === undefined || Math.abs(from - to) !== 1) continue
    const needed = estimateLabelWidth(label) + EDGE_LABEL_CLEARANCE
    const gapIndex = Math.min(from, to)
    gaps[gapIndex] = Math.max(gaps[gapIndex], needed)
  }
  return gaps
}

/**
 * Ordered as the prompt introduces them: the default first, then the shapes
 * that carry a more specific meaning.
 *
 * Fields besides `name` and `hint` describe how the renderer decorates the
 * layout:
 * - `edges` — draw arrows between nodes; shapes whose arrangement already
 *   conveys order leave them off.
 * - `badge` — the rail position for node numbers; only the timeline uses it.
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
    geometry(nodes, edges, width) {
      const count = Math.max(1, nodes.length)
      const columnCount = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(count))))
      const rowCount = Math.max(1, Math.ceil(count / columnCount))
      const height = Math.max(220, Math.min(360, 110 * Math.max(1, Math.ceil(count / 3))))
      const cellWidth = width / columnCount
      const cellHeight = height / rowCount
      const boxWidth = Math.max(40, Math.min(150, cellWidth - 24))
      const boxHeight = Math.min(62, cellHeight - 22)
      const boxes = nodes.map((node, index) => box(
        node,
        (index % columnCount) * cellWidth + cellWidth / 2,
        Math.floor(index / columnCount) * cellHeight + cellHeight / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width, height, boxWidth, boxHeight }
    },
  },
  {
    name: 'flow',
    hint: '从左到右的步骤或数据流',
    edges: true,
    cornerRadius: 10,
    geometry(nodes, edges, availableWidth) {
      const count = Math.max(1, nodes.length)
      const gaps = flowGaps(nodes, edges)
      const totalGap = gaps.reduce((sum, gap) => sum + gap, 0)
      const height = 200
      const boxWidth = Math.max(FLOW_BOX_WIDTH.min, Math.min(FLOW_BOX_WIDTH.max, (availableWidth - totalGap) / count))
      const boxHeight = 58
      const rowWidth = boxWidth * count + totalGap
      const width = Math.max(availableWidth, rowWidth)
      const startX = (width - rowWidth) / 2
      let left = startX
      const boxes = nodes.map((node, index) => {
        const placed = box(node, left + boxWidth / 2, height / 2, boxWidth, boxHeight)
        left += boxWidth + (gaps[index] ?? 0)
        return placed
      })
      return { boxes, width, height, boxWidth, boxHeight }
    },
  },
  {
    name: 'stack',
    hint: '自上而下的分层或包含关系',
    edges: false,
    labelAlign: 'start',
    cornerRadius: 6,
    geometry(nodes, edges, width) {
      const count = Math.max(1, nodes.length)
      const gap = 14
      const boxWidth = width - 40
      const boxHeight = 46
      const stackHeight = count * boxHeight + gap * (count - 1)
      const height = Math.max(200, stackHeight + 30)
      const startY = (height - stackHeight) / 2
      const boxes = nodes.map((node, index) => box(
        node,
        width / 2,
        startY + index * (boxHeight + gap) + boxHeight / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width, height, boxWidth, boxHeight }
    },
  },
  {
    name: 'cycle',
    hint: '闭环循环',
    edges: false,
    ring: true,
    cornerRadius: 10,
    geometry(nodes, edges, availableWidth) {
      const count = Math.max(1, nodes.length)
      const boxWidth = CYCLE_BOX.width
      const boxHeight = CYCLE_BOX.height
      // For boxes spaced evenly on a circle, the chord between neighbours is
      // 2r·sin(π/n). Requiring that chord to exceed the box diagonal plus a
      // small gap makes an overlap impossible at any rotation, so the ring
      // grows with the node count instead of squeezing boxes together.
      const chordFactor = count > 1 ? 2 * Math.sin(Math.PI / count) : 0
      const requiredRadius = chordFactor > 0
        ? (Math.hypot(boxWidth, boxHeight) + CYCLE_BOX_GAP) / chordFactor
        : 0
      const radius = Math.max(CYCLE_MIN_RADIUS, requiredRadius)
      const size = Math.ceil(2 * (radius + boxWidth / 2 + CYCLE_EDGE_MARGIN))
      // The ring keeps its square proportions; a wider viewBox adds horizontal
      // space around the centred ring.
      const width = Math.max(availableWidth, size)
      const boxes = nodes.map((node, index) => {
        // Start at twelve o'clock so three nodes form a readable triangle.
        const angle = (index / count) * Math.PI * 2 - Math.PI / 2
        return box(
          node,
          width / 2 + Math.cos(angle) * radius,
          size / 2 + Math.sin(angle) * radius,
          boxWidth,
          boxHeight,
        )
      })
      return { boxes, width, height: size, boxWidth, boxHeight, radius }
    },
  },
  {
    name: 'timeline',
    hint: '时间或阶段推进',
    edges: false,
    badge: 'spine',
    rail: true,
    cornerRadius: 10,
    geometry(nodes, edges, width) {
      const count = Math.max(1, nodes.length)
      const rowHeight = 56
      const height = Math.max(200, count * rowHeight + 24)
      const boxWidth = width - 150
      const boxHeight = 42
      const spineX = 34
      const boxes = nodes.map((node, index) => box(
        node,
        spineX + 26 + boxWidth / 2,
        12 + index * rowHeight + rowHeight / 2,
        boxWidth,
        boxHeight,
      ))
      return { boxes, width, height, boxWidth, boxHeight, spineX }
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

/** Lay out one layer at a given width; edge-only layouts use the second argument. */
export function computeLayout(name, nodes, edges = [], width = DEFAULT_CANVAS_WIDTH) {
  return layoutDefinition(name).geometry(nodes, edges, width)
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
 * Tallest drawing any layout produces for the largest layer the prompt allows,
 * so the SVG shows every layout without scaling labels down.
 */
const SAMPLE_LAYER_NODES = Array.from(
  { length: MAX_NODES_PER_LAYER },
  (_, index) => ({ id: `n${index}`, label: `N${index}` }),
)

export const MAX_LAYOUT_HEIGHT = Math.ceil(Math.max(
  ...LAYOUT_NAMES.map(name => computeLayout(name, SAMPLE_LAYER_NODES).height),
))
