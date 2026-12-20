/**
 * Pure data normalization and geometry for the conversation visualization canvas.
 *
 * OpenUI Lang preserves null array elements without reporting parser errors, so
 * this module validates the props it receives and reports each repair it makes.
 */

import { normalizeLayout } from './layouts.js'

/**
 * Every repair the normalizer can report. The renderer, the prompt and the
 * locale dictionaries use these ids as their shared vocabulary.
 */
export const CANVAS_ISSUES = Object.freeze({
  INVALID_DIAGRAMS: 'invalid-diagrams',
  INVALID_DIAGRAM: 'invalid-diagram',
  INVALID_LAYERS: 'invalid-layers',
  INVALID_LAYER: 'invalid-layer',
  INVALID_NODES: 'invalid-nodes',
  INVALID_NODE: 'invalid-node',
  DUPLICATE_NODE_ID: 'duplicate-node-id',
  INVALID_EDGES: 'invalid-edges',
  INVALID_EDGE: 'invalid-edge',
  DANGLING_EDGE: 'dangling-edge',
  INVALID_TABLE: 'invalid-table',
  INVALID_TABLE_ROW: 'invalid-table-row',
  TABLE_COLUMN_MISMATCH: 'table-column-mismatch',
  INVALID_CARDS: 'invalid-cards',
  INVALID_CARD: 'invalid-card',
})

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function toText(value, fallback = '') {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return fallback
}

/** Trimmed text, used where an empty value means "unusable". */
const toIdentifier = value => toText(value).trim()

/**
 * Walk an optional array prop.
 *
 * Every list prop on Canvas behaves this way: absent and null mean "not
 * provided" and stay silent; a non-array marks the whole list invalid; an
 * unusable element is dropped on its own. A guard that knows why it dropped an
 * element records that reason and returns `DROPPED`; anything else returns
 * `undefined` and is reported as an invalid item.
 */
function collectItems(input, issues, { invalidList, invalidItem }, map) {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) {
    issues.add(invalidList)
    return []
  }

  const collected = []
  for (const [index, candidate] of input.entries()) {
    const item = map(candidate, index)
    if (item === DROPPED) continue
    if (item === undefined) issues.add(invalidItem)
    else collected.push(item)
  }
  return collected
}

/**
 * Record a specific repair and signal that the element's drop is accounted for,
 * so `collectItems` does not add the generic invalid-item report on top of it.
 */
const DROPPED = Symbol('dropped')

function drop(issues, issue) {
  issues.add(issue)
  return DROPPED
}

function normalizeNodes(input, issues) {
  const identifiers = new Set()
  return collectItems(input, issues, { invalidList: CANVAS_ISSUES.INVALID_NODES, invalidItem: CANVAS_ISSUES.INVALID_NODE }, candidate => {
    if (!isRecord(candidate)) return undefined
    const id = toIdentifier(candidate.id)
    if (!id) return undefined
    // A repeated id would give two nodes the same React key and the same
    // position slot, so the later one is dropped rather than merged.
    if (identifiers.has(id)) return drop(issues, CANVAS_ISSUES.DUPLICATE_NODE_ID)
    identifiers.add(id)
    return {
      id,
      label: toText(candidate.label, id),
      group: toText(candidate.group),
      desc: toText(candidate.desc),
    }
  })
}

function normalizeEdges(input, nodes, issues) {
  const identifiers = new Set(nodes.map(node => node.id))
  return collectItems(input, issues, { invalidList: CANVAS_ISSUES.INVALID_EDGES, invalidItem: CANVAS_ISSUES.INVALID_EDGE }, candidate => {
    if (!isRecord(candidate)) return undefined
    const from = toIdentifier(candidate.from)
    const to = toIdentifier(candidate.to)
    if (!from || !to || from === to) return drop(issues, CANVAS_ISSUES.INVALID_EDGE)
    // Edges resolve within their own layer, so an id that exists only in
    // another layer is still dangling.
    if (!identifiers.has(from) || !identifiers.has(to)) return drop(issues, CANVAS_ISSUES.DANGLING_EDGE)
    return { from, to, label: toText(candidate.label) }
  })
}

function normalizeLayers(input, issues) {
  return collectItems(input, issues, { invalidList: CANVAS_ISSUES.INVALID_LAYERS, invalidItem: CANVAS_ISSUES.INVALID_LAYER }, (candidate, index) => {
    if (!isRecord(candidate)) return undefined
    const id = toIdentifier(candidate.id) || `layer-${index + 1}`
    const nodes = normalizeNodes(candidate.nodes, issues)
    return {
      id,
      name: toText(candidate.name, id),
      summary: toText(candidate.summary),
      layout: normalizeLayout(candidate.layout),
      nodes,
      edges: normalizeEdges(candidate.edges, nodes, issues),
    }
  })
}

function normalizeDiagrams(input, issues) {
  return collectItems(input, issues, { invalidList: CANVAS_ISSUES.INVALID_DIAGRAMS, invalidItem: CANVAS_ISSUES.INVALID_DIAGRAM }, candidate => {
    if (!isRecord(candidate)) return undefined
    return {
      title: toText(candidate.title),
      caption: toText(candidate.caption),
      layers: normalizeLayers(candidate.layers, issues),
    }
  })
}

function normalizeTable(input, issues) {
  if (input === undefined || input === null) return null
  if (!isRecord(input) || !Array.isArray(input.columns) || !Array.isArray(input.rows)) {
    issues.add(CANVAS_ISSUES.INVALID_TABLE)
    return null
  }

  const columns = input.columns.map(column => toText(column))
  const rows = []
  for (const candidate of input.rows) {
    if (!Array.isArray(candidate)) {
      issues.add(CANVAS_ISSUES.INVALID_TABLE_ROW)
      continue
    }
    if (candidate.length !== columns.length) issues.add(CANVAS_ISSUES.TABLE_COLUMN_MISMATCH)
    rows.push(columns.map((_, columnIndex) => toText(candidate[columnIndex])))
  }
  return { columns, rows }
}

function normalizeCards(input, issues) {
  return collectItems(input, issues, { invalidList: CANVAS_ISSUES.INVALID_CARDS, invalidItem: CANVAS_ISSUES.INVALID_CARD }, candidate => {
    if (!isRecord(candidate)) return undefined
    return {
      title: toText(candidate.title),
      body: toText(candidate.body),
      tone: toText(candidate.tone),
    }
  })
}

/**
 * Return a render-safe Canvas model plus machine-readable repair diagnostics.
 * Invalid array elements are skipped; short table rows are padded and long rows
 * are truncated to the declared columns. Optional null placeholders stay valid.
 */
export function normalizeCanvasProps(input) {
  const source = isRecord(input) ? input : {}
  const issues = new Set()
  return {
    title: toText(source.title),
    subtitle: toText(source.subtitle),
    diagrams: normalizeDiagrams(source.diagrams, issues),
    table: normalizeTable(source.table, issues),
    cards: normalizeCards(source.cards, issues),
    issues: [...issues],
  }
}

/** Where a ray from the centre of a rectangle leaves that rectangle. */
function rectangleBoundary(center, directionX, directionY, width, height) {
  const horizontalScale = directionX === 0 ? Infinity : (width / 2) / Math.abs(directionX)
  const verticalScale = directionY === 0 ? Infinity : (height / 2) / Math.abs(directionY)
  const scale = Math.min(horizontalScale, verticalScale)
  return { x: center.x + directionX * scale, y: center.y + directionY * scale }
}

/**
 * Connect rectangle boundaries. The target stops eight units before its border
 * so the arrow head remains visible after nodes paint.
 * Returns null for coincident or unusable points, so the caller can skip the edge.
 */
export function calculateEdgeEndpoints(source, target, nodeWidth, nodeHeight) {
  const coordinates = [source?.x, source?.y, target?.x, target?.y, nodeWidth, nodeHeight]
  if (!coordinates.every(Number.isFinite) || nodeWidth <= 0 || nodeHeight <= 0) return null

  const deltaX = target.x - source.x
  const deltaY = target.y - source.y
  const distance = Math.hypot(deltaX, deltaY)
  if (distance === 0) return null

  const unitX = deltaX / distance
  const unitY = deltaY / distance
  const sourceBoundary = rectangleBoundary(source, deltaX, deltaY, nodeWidth, nodeHeight)
  const targetBoundary = rectangleBoundary(target, -deltaX, -deltaY, nodeWidth, nodeHeight)
  const start = { x: sourceBoundary.x + unitX * 2, y: sourceBoundary.y + unitY * 2 }
  const end = { x: targetBoundary.x - unitX * 8, y: targetBoundary.y - unitY * 8 }
  const remainingLength = (end.x - start.x) * unitX + (end.y - start.y) * unitY
  return remainingLength > 0 ? { start, end } : null
}
