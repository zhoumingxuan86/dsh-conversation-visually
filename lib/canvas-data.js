/**
 * Pure data normalization and geometry for the conversation visualization canvas.
 * OpenUI Lang can preserve null array elements without reporting parser errors,
 * so the renderer validates its own input instead of trusting the component schema.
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

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function toText(value, fallback = '') {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return fallback
}

function toIdentifier(value) {
  return toText(value).trim()
}

function normalizeNodes(input, issues) {
  if (!Array.isArray(input)) {
    if (input !== undefined && input !== null) issues.add(CANVAS_ISSUES.INVALID_NODES)
    return []
  }

  const nodes = []
  const identifiers = new Set()
  for (const candidate of input) {
    if (!isRecord(candidate)) {
      issues.add(CANVAS_ISSUES.INVALID_NODE)
      continue
    }
    const id = toIdentifier(candidate.id)
    if (!id) {
      issues.add(CANVAS_ISSUES.INVALID_NODE)
      continue
    }
    if (identifiers.has(id)) {
      issues.add(CANVAS_ISSUES.DUPLICATE_NODE_ID)
      continue
    }
    identifiers.add(id)
    nodes.push({
      id,
      label: toText(candidate.label, id),
      group: toText(candidate.group),
      desc: toText(candidate.desc),
    })
  }
  return nodes
}

function normalizeEdges(input, nodes, issues) {
  if (!Array.isArray(input)) {
    if (input !== undefined && input !== null) issues.add(CANVAS_ISSUES.INVALID_EDGES)
    return []
  }

  const identifiers = new Set(nodes.map(node => node.id))
  const edges = []
  for (const candidate of input) {
    if (!isRecord(candidate)) {
      issues.add(CANVAS_ISSUES.INVALID_EDGE)
      continue
    }
    const from = toIdentifier(candidate.from)
    const to = toIdentifier(candidate.to)
    if (!from || !to) {
      issues.add(CANVAS_ISSUES.INVALID_EDGE)
      continue
    }
    if (!identifiers.has(from) || !identifiers.has(to)) {
      issues.add(CANVAS_ISSUES.DANGLING_EDGE)
      continue
    }
    edges.push({ from, to, label: toText(candidate.label) })
  }
  return edges
}

function normalizeLayers(input, issues) {
  if (!Array.isArray(input)) {
    if (input !== undefined && input !== null) issues.add(CANVAS_ISSUES.INVALID_LAYERS)
    return []
  }

  const layers = []
  for (const [layerIndex, candidate] of input.entries()) {
    if (!isRecord(candidate)) {
      issues.add(CANVAS_ISSUES.INVALID_LAYER)
      continue
    }
    const id = toIdentifier(candidate.id) || `layer-${layerIndex + 1}`
    const nodes = normalizeNodes(candidate.nodes, issues)
    layers.push({
      id,
      name: toText(candidate.name, id),
      summary: toText(candidate.summary),
      nodes,
      edges: normalizeEdges(candidate.edges, nodes, issues),
    })
  }
  return layers
}

function normalizeDiagrams(input, issues) {
  if (!Array.isArray(input)) {
    if (input !== undefined && input !== null) issues.add(CANVAS_ISSUES.INVALID_DIAGRAMS)
    return []
  }

  const diagrams = []
  for (const candidate of input) {
    if (!isRecord(candidate)) {
      issues.add(CANVAS_ISSUES.INVALID_DIAGRAM)
      continue
    }
    diagrams.push({
      title: toText(candidate.title),
      caption: toText(candidate.caption),
      layers: normalizeLayers(candidate.layers, issues),
    })
  }
  return diagrams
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
  if (!Array.isArray(input)) {
    if (input !== undefined && input !== null) issues.add(CANVAS_ISSUES.INVALID_CARDS)
    return []
  }

  const cards = []
  for (const candidate of input) {
    if (!isRecord(candidate)) {
      issues.add(CANVAS_ISSUES.INVALID_CARD)
      continue
    }
    cards.push({
      title: toText(candidate.title),
      body: toText(candidate.body),
      tone: toText(candidate.tone),
    })
  }
  return cards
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

function rectangleBoundary(center, directionX, directionY, width, height) {
  const horizontalScale = directionX === 0 ? Infinity : (width / 2) / Math.abs(directionX)
  const verticalScale = directionY === 0 ? Infinity : (height / 2) / Math.abs(directionY)
  const scale = Math.min(horizontalScale, verticalScale)
  return {
    x: center.x + directionX * scale,
    y: center.y + directionY * scale,
  }
}

/**
 * Connect rectangle boundaries rather than node centers. The target stops eight
 * units before its border so the arrow head remains visible after nodes paint.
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
