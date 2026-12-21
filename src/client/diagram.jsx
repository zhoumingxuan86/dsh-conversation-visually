/**
 * The vector diagram for one layer: decorations, edges, nodes and the detail
 * panel for the selected node.
 *
 * Layout geometry and decoration flags come from `src/host/layouts.js`; this module
 * draws a box at a position and applies the decorations the layout asks for.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { calculateEdgeEndpoints } from '../host/canvas-data.js'
import { computeLayout, DEFAULT_CANVAS_WIDTH, layoutDefinition, MIN_CANVAS_WIDTH } from '../host/layouts.js'
import { useFence } from './fence-context.js'
import { styles, toneAccent, toneSurface } from './styles.js'

/** The DOM measures before paint; server rendering measures through a passive effect. */
const useMeasureEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Track the width available to the drawing. Geometry uses that width as its
 * viewBox, so the drawing fills the conversation panel at 1:1.
 */
function useAvailableWidth(ref) {
  const [width, setWidth] = useState(0)
  useMeasureEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => setWidth(Math.floor(element.clientWidth || 0))
    measure()
    const observer = new ResizeObserver(entries => {
      const next = Math.floor(entries[0]?.contentRect.width ?? 0)
      setWidth(previous => (previous === next ? previous : next))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

/** Decorations behind the nodes, drawn first so they stay under every box. */
function Decorations({ layout, geometry }) {
  const { width, height, radius, spineX, boxes } = geometry
  return (
    <>
      {layout.ring && boxes.length > 1 && (
        <circle cx={width / 2} cy={height / 2} r={radius} style={styles.svgRing} />
      )}
      {layout.rail && (
        <line x1={spineX} y1={16} x2={spineX} y2={height - 16} style={styles.svgSpine} />
      )}
    </>
  )
}

function Edges({ edges, boxes, boxWidth, boxHeight, markerId }) {
  return edges.map((edge, index) => {
    const source = boxes.get(edge.from)
    const target = boxes.get(edge.to)
    const endpoints = source && target ? calculateEdgeEndpoints(source, target, boxWidth, boxHeight) : null
    if (!endpoints) return null
    const { start, end } = endpoints
    return (
      <g key={`${edge.from}-${edge.to}-${index}`}>
        <line
          x1={start.x} y1={start.y} x2={end.x} y2={end.y}
          style={styles.svgEdge}
          markerEnd={`url(#${markerId})`}
        />
        {edge.label && (
          <text x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 6} textAnchor="middle" style={styles.svgEdgeLabel}>
            {edge.label}
          </text>
        )}
      </g>
    )
  })
}

function ArrowMarker({ markerId }) {
  return (
    <defs>
      <marker id={markerId} markerWidth={8} markerHeight={8} refX={6} refY={3} orient="auto">
        <path d="M0,0 L0,6 L7,3 z" style={styles.svgArrowHead} />
      </marker>
    </defs>
  )
}

/** The numbered badge a layout asks for, or null when it wants none. */
function Badge({ layout, box, index, geometry }) {
  if (layout.badge === 'spine') {
    return (
      <>
        <circle cx={geometry.spineX} cy={box.y} r={7} fill={toneAccent(box.node.group)} style={styles.svgSpineDot} />
        <text x={geometry.spineX - 14} y={box.y + 4} textAnchor="end" style={styles.svgSpineLabel}>{index + 1}</text>
      </>
    )
  }
  return null
}

function NodeBox({ layout, box, index, geometry, selected, onSelect, detailsId }) {
  const { node } = box
  const alignStart = layout.labelAlign === 'start'
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={node.label}
      aria-expanded={selected}
      aria-controls={selected ? detailsId : undefined}
      onClick={() => onSelect(node.id)}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onSelect(node.id)
      }}
      style={styles.svgNode}
    >
      <title>{node.desc ? `${node.label}：${node.desc}` : node.label}</title>
      <Badge layout={layout} box={box} index={index} geometry={geometry} />
      <rect
        x={box.x - box.width / 2}
        y={box.y - box.height / 2}
        width={box.width}
        height={box.height}
        rx={layout.cornerRadius}
        fill={toneSurface(node.group)}
        stroke={selected ? styles.selectedStroke : toneAccent(node.group)}
        strokeWidth={selected ? styles.selectedStrokeWidth : styles.idleStrokeWidth}
      />
      <text
        x={alignStart ? box.x - box.width / 2 + 16 : box.x}
        y={box.y + 4}
        textAnchor={alignStart ? 'start' : 'middle'}
        style={styles.svgNodeLabel}
      >
        {node.label}
      </text>
    </g>
  )
}

/** Interactive diagram: decorations, clickable nodes and a detail panel. */
export function Diagram({ layer, identifier }) {
  const { t } = useFence()
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const regionRef = useRef(null)
  const availableWidth = useAvailableWidth(regionRef)
  // Both ids derive from the figure identifier, so each figure needs one `useId`.
  const markerId = `cv-arrow-${identifier}`
  const detailsId = `cv-details-${identifier}`

  const layout = layoutDefinition(layer.layout)
  const geometry = computeLayout(
    layout.name,
    layer.nodes,
    layer.edges,
    Math.max(MIN_CANVAS_WIDTH, availableWidth || DEFAULT_CANVAS_WIDTH),
  )
  const { boxes, width, height, boxWidth, boxHeight } = geometry
  const positions = new Map(boxes.map(box => [box.node.id, box]))
  const selectedNode = layer.nodes.find(node => node.id === selectedNodeId) ?? null
  const toggle = nodeId => setSelectedNodeId(previous => (previous === nodeId ? null : nodeId))

  return (
    <div>
      <div ref={regionRef} role="region" aria-label={t('diagramScrollRegion')} tabIndex={0} style={styles.scrollRegion}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height={height}
          role="group"
          aria-label={layer.name}
          data-layout={layout.name}
          style={{ ...styles.svg, minWidth: width }}
        >
          <Decorations layout={layout} geometry={geometry} />
          {layout.edges && (
            <Edges edges={layer.edges} boxes={positions} boxWidth={boxWidth} boxHeight={boxHeight} markerId={markerId} />
          )}
          <ArrowMarker markerId={markerId} />
          {boxes.map((box, index) => (
            <NodeBox
              key={box.node.id}
              layout={layout}
              box={box}
              index={index}
              geometry={geometry}
              selected={selectedNodeId === box.node.id}
              onSelect={toggle}
              detailsId={detailsId}
            />
          ))}
        </svg>
      </div>
      {selectedNode && (
        <div id={detailsId} role="status" style={{ ...styles.note, ...styles.nodeDetails }}>
          <strong>{selectedNode.label}</strong>：{selectedNode.desc || t('noDetails')}
        </div>
      )}
    </div>
  )
}
