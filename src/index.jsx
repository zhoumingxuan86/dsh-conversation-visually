/**
 * Client half of the dsh-conversation-visually bundle.
 *
 * Intercepts ```openui-lang fences in the chat Markdown flow and renders them
 * with the OpenUI React renderer against our fixed `Canvas` component library.
 * No Gateway, no API key, no network.
 */
import React, { createContext, useContext, useId, useRef, useState } from 'react'
import { Renderer, defineComponent, createLibrary } from '@openuidev/react-lang'
import { buildOpenUILibrary } from '../lib/openui-library.js'
import { calculateEdgeEndpoints, normalizeCanvasProps } from '../lib/canvas-data.js'
import { recordFenceErrors, resolveFenceError } from './fence-state.js'
import englishMessages from '../locale/en.json'
import chineseMessages from '../locale/zh.json'

const DIAGRAM_WIDTH = 760
// A null-prototype object, not a frozen literal: `tone` comes from model output,
// and a plain object would answer for inherited keys like `constructor` or
// `__proto__`, letting a non-colour value reach the CSS below.
const TONE_ACCENTS = Object.assign(Object.create(null), {
  blue: '#2563eb',
  green: '#059669',
  amber: '#d97706',
  violet: '#7c3aed',
  slate: '#475569',
})
const DEFAULT_TONE = 'blue'
const FenceContext = createContext({ t: key => key, code: '' })

function toneAccent(name) {
  return typeof name === 'string' && name in TONE_ACCENTS ? TONE_ACCENTS[name] : TONE_ACCENTS[DEFAULT_TONE]
}

function toneSurface(name) {
  return `color-mix(in srgb, ${toneAccent(name)} 14%, var(--dsw-alias-bg-layer-1))`
}

function sanitizeIdentifier(identifier) {
  return identifier.replace(/[^a-zA-Z0-9_-]/g, '')
}

const FOCUS_STYLES = `
[data-conversation-visually="1"] button:focus-visible,
[data-conversation-visually="1"] [role="region"]:focus-visible,
[data-conversation-visually-error] summary:focus-visible,
[data-conversation-visually-warning] summary:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
[data-conversation-visually="1"] svg g[role="button"]:focus-visible rect {
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 3px;
}
`

function SourceDetails({ code }) {
  const { t } = useContext(FenceContext)
  return (
    <details style={{ marginTop: 8 }}>
      <summary style={{ cursor: 'pointer', color: 'var(--dsw-alias-label-primary)' }}>{t('viewSource')}</summary>
      <pre
        style={{
          margin: '8px 0 0', padding: 12, maxHeight: 260, overflow: 'auto',
          border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8,
          background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
          fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
        }}
      >
        <code>{code || t('emptySource')}</code>
      </pre>
    </details>
  )
}

/**
 * Which locale keys describe each repair, so the warning names what actually
 * happened instead of reciting every repair the normalizer can perform.
 *
 * The list is grouped by the thing that was wrong, not by issue id: one group
 * can cover several ids (`invalid-node` and `duplicate-node-id` are both "some
 * nodes were dropped"). Ordering here is the order the reader sees, and the
 * first group whose issue appears decides nothing — every matching group is
 * listed, because a program can fail in more than one way at once.
 */
const ISSUE_GROUPS = Object.freeze([
  { issues: ['dangling-edge'], key: 'issueDanglingEdge' },
  { issues: ['invalid-edge', 'invalid-edges'], key: 'issueInvalidEdge' },
  { issues: ['duplicate-node-id'], key: 'issueDuplicateNode' },
  { issues: ['invalid-node', 'invalid-nodes'], key: 'issueInvalidNode' },
  { issues: ['invalid-layer', 'invalid-layers'], key: 'issueInvalidLayer' },
  { issues: ['invalid-diagram', 'invalid-diagrams'], key: 'issueInvalidDiagram' },
  { issues: ['table-column-mismatch', 'invalid-table-row', 'invalid-table'], key: 'issueTableRow' },
  { issues: ['invalid-card', 'invalid-cards'], key: 'issueInvalidCard' },
])

/** Describe the observed repairs, or fall back to a generic line. */
function describeIssues(issues, t) {
  const seen = new Set(issues)
  const lines = []
  for (const group of ISSUE_GROUPS) {
    if (group.issues.some(issue => seen.has(issue))) lines.push(t(group.key))
  }
  return lines.length > 0 ? lines : [t('partialWarningBody')]
}

function ContentWarning({ issues, code }) {
  const { t } = useContext(FenceContext)
  if (!issues.length) return null
  const lines = describeIssues(issues, t)
  return (
    <div
      role="note"
      data-conversation-visually-warning
      data-issues={issues.join(',')}
      style={{
        margin: '10px 0', padding: '8px 12px', borderRadius: 8,
        borderLeft: '3px solid var(--dsw-alias-state-warn-primary)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
        fontSize: 13, lineHeight: 1.5,
      }}
    >
      <strong>{t('partialWarningTitle')}</strong>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {lines.map(line => <li key={line}>{line}</li>)}
      </ul>
      <SourceDetails code={code} />
    </div>
  )
}

function ErrorNotice({ code, error, empty = false }) {
  const { t } = useContext(FenceContext)
  const detail = typeof error?.message === 'string' ? error.message : ''
  return (
    <section
      role="alert"
      data-conversation-visually-error
      style={{
        margin: '10px 0', padding: 16, borderRadius: 12,
        border: '1px solid var(--dsw-alias-state-error-primary)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'inherit', fontSize: 13, lineHeight: 1.5,
      }}
    >
      <strong style={{ display: 'block', marginBottom: 4 }}>
        {empty ? t('emptyFenceTitle') : t('renderErrorTitle')}
      </strong>
      <div>{empty ? t('emptyFenceBody') : t('renderErrorBody')}</div>
      {detail ? <div style={{ marginTop: 6, color: 'var(--dsw-alias-label-secondary)' }}>{detail}</div> : null}
      <SourceDetails code={code} />
    </section>
  )
}

/** Interactive layered vector diagram: layer tabs, clickable nodes, edge labels. */
function Diagram({ layer }) {
  const { t } = useContext(FenceContext)
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const instanceId = sanitizeIdentifier(useId())
  const markerId = `cv-arrow-${instanceId}`
  const detailsId = `cv-details-${instanceId}`
  const nodes = layer.nodes
  const edges = layer.edges
  const width = DIAGRAM_WIDTH
  const height = Math.max(220, Math.min(360, 110 * Math.max(1, Math.ceil(nodes.length / 3))))
  const columnCount = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(Math.max(1, nodes.length)))))
  const rowCount = Math.max(1, Math.ceil(Math.max(1, nodes.length) / columnCount))
  const cellWidth = width / columnCount
  const cellHeight = height / rowCount
  const nodeWidth = Math.min(150, cellWidth - 24)
  const nodeHeight = Math.min(62, cellHeight - 22)
  const positions = new Map()
  nodes.forEach((node, index) => {
    positions.set(node.id, {
      x: (index % columnCount) * cellWidth + cellWidth / 2,
      y: Math.floor(index / columnCount) * cellHeight + cellHeight / 2,
    })
  })
  const selectedNode = nodes.find(node => node.id === selectedNodeId) ?? null
  const onSelect = node => setSelectedNodeId(previous => (previous === node.id ? null : node.id))

  return (
    <div>
      <div
        role="region"
        aria-label={t('diagramScrollRegion')}
        tabIndex={0}
        style={{ overflowX: 'auto', borderRadius: 12 }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          role="group"
          aria-label={layer.name}
          style={{
            display: 'block', minWidth: width, maxHeight: 360,
            background: 'var(--dsw-alias-bg-layer-2)', borderRadius: 12,
          }}
        >
          {edges.map((edge, index) => {
            const source = positions.get(edge.from)
            const target = positions.get(edge.to)
            const endpoints = source && target
              ? calculateEdgeEndpoints(source, target, nodeWidth, nodeHeight)
              : null
            if (!endpoints) return null
            const { start, end } = endpoints
            return (
              <g key={`${edge.from}-${edge.to}-${index}`}>
                <line
                  x1={start.x} y1={start.y} x2={end.x} y2={end.y}
                  stroke="var(--dsw-alias-label-secondary)" strokeWidth={1.6}
                  markerEnd={`url(#${markerId})`}
                />
                {edge.label ? (
                  <text
                    x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 6}
                    textAnchor="middle" fontSize={11} fill="var(--dsw-alias-label-secondary)"
                  >
                    {edge.label}
                  </text>
                ) : null}
              </g>
            )
          })}
          <defs>
            <marker id={markerId} markerWidth={8} markerHeight={8} refX={6} refY={3} orient="auto">
              <path d="M0,0 L0,6 L7,3 z" fill="var(--dsw-alias-label-secondary)" />
            </marker>
          </defs>
          {nodes.map(node => {
            const position = positions.get(node.id)
            const isSelected = selectedNodeId === node.id
            return (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-label={node.label}
                aria-pressed={isSelected}
                aria-expanded={isSelected}
                aria-controls={isSelected ? detailsId : undefined}
                onClick={() => onSelect(node)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(node)
                  }
                }}
                style={{ cursor: 'pointer' }}
              >
                <title>{node.desc ? `${node.label}：${node.desc}` : node.label}</title>
                <rect
                  x={position.x - nodeWidth / 2} y={position.y - nodeHeight / 2}
                  width={nodeWidth} height={nodeHeight} rx={10}
                  fill={toneSurface(node.group)}
                  stroke={isSelected ? 'var(--dsw-alias-brand-primary)' : toneAccent(node.group)}
                  strokeWidth={isSelected ? 3 : 1.5}
                />
                <text
                  x={position.x} y={position.y + 4} textAnchor="middle"
                  fontSize={12} fontWeight={600} fill="var(--dsw-alias-label-primary)"
                >
                  {node.label}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      {selectedNode ? (
        <div
          id={detailsId}
          role="status"
          style={{
            marginTop: 8, padding: '8px 12px', borderRadius: 8,
            borderLeft: '3px solid var(--dsw-alias-brand-primary)',
            background: 'var(--dsw-alias-bg-layer-2)',
            fontSize: 13, lineHeight: 1.5, color: 'var(--dsw-alias-label-primary)',
          }}
        >
          <strong>{selectedNode.label}</strong>：{selectedNode.desc || t('noDetails')}
        </div>
      ) : null}
    </div>
  )
}

/** One titled figure with its own keyboard-accessible layer switcher. */
function DiagramFigure({ diagram, diagramIndex, figureCount }) {
  const { t } = useContext(FenceContext)
  const [layerIndex, setLayerIndex] = useState(0)
  const tabReferences = useRef([])
  const identifier = sanitizeIdentifier(useId())
  const layers = diagram.layers
  const currentIndex = Math.min(layerIndex, Math.max(0, layers.length - 1))
  const layer = layers[currentIndex] ?? null
  const panelId = `cv-panel-${identifier}`

  const selectLayer = (index, moveFocus = false) => {
    setLayerIndex(index)
    if (moveFocus) tabReferences.current[index]?.focus()
  }
  const onLayerKeyDown = (event, index) => {
    let nextIndex
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % layers.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + layers.length) % layers.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = layers.length - 1
    else return
    event.preventDefault()
    selectLayer(nextIndex, true)
  }

  return (
    <figure style={{ margin: '0 0 16px' }}>
      <figcaption style={{ marginBottom: 6 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>
          {figureCount > 1 ? `${t('figureLabel')} ${diagramIndex + 1}. ` : ''}
          {diagram.title || t('untitledDiagram')}
        </span>
        {diagram.caption ? (
          <span style={{ display: 'block', marginTop: 2, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
            {diagram.caption}
          </span>
        ) : null}
      </figcaption>

      {layers.length > 1 ? (
        <div role="tablist" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {layers.map((item, index) => (
            <button
              key={`${item.id}-${index}`}
              ref={element => { tabReferences.current[index] = element }}
              id={`cv-tab-${identifier}-${index}`}
              role="tab"
              aria-selected={index === currentIndex}
              aria-controls={panelId}
              tabIndex={index === currentIndex ? 0 : -1}
              onClick={() => selectLayer(index)}
              onKeyDown={event => onLayerKeyDown(event, index)}
              style={{
                cursor: 'pointer', padding: '5px 11px', borderRadius: 999, fontSize: 12,
                border: `1px solid ${index === currentIndex ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l1)'}`,
                background: index === currentIndex
                  ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, var(--dsw-alias-bg-layer-1))'
                  : 'var(--dsw-alias-bg-layer-2)',
                color: 'var(--dsw-alias-label-primary)',
                fontWeight: index === currentIndex ? 600 : 400,
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
      ) : null}

      {layer ? (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={layers.length > 1 ? `cv-tab-${identifier}-${currentIndex}` : undefined}
        >
          {layer.summary ? (
            <p style={{ margin: '4px 0 8px', fontSize: 13, color: 'var(--dsw-alias-label-secondary)' }}>
              {layer.summary}
            </p>
          ) : null}
          <Diagram key={`${layer.id}-${currentIndex}`} layer={layer} />
        </div>
      ) : null}
    </figure>
  )
}

/** The fixed renderer for a Canvas program: diagrams, table, cards. */
function Canvas({ props }) {
  const { t, code } = useContext(FenceContext)
  const normalized = normalizeCanvasProps(props)
  const hasContent = Boolean(normalized.diagrams.length || normalized.table || normalized.cards.length)

  return (
    <section
      data-conversation-visually="1"
      style={{
        margin: '10px 0', padding: 16,
        border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 14,
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'inherit',
      }}
    >
      <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{normalized.title || t('canvasTitle')}</h2>
      {normalized.subtitle ? (
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--dsw-alias-label-secondary)' }}>
          {normalized.subtitle}
        </p>
      ) : null}

      <ContentWarning issues={normalized.issues} code={code} />

      {normalized.diagrams.length ? (
        <div style={{ marginTop: 8 }}>
          {normalized.diagrams.map((diagram, index) => (
            <DiagramFigure
              key={`${index}-${diagram.title}`}
              diagram={diagram}
              diagramIndex={index}
              figureCount={normalized.diagrams.length}
            />
          ))}
        </div>
      ) : null}

      {normalized.table && normalized.table.columns.length ? (
        <div style={{ marginTop: 14, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, border: '1px solid var(--dsw-alias-border-l1)' }}>
            <caption style={{ marginBottom: 6, textAlign: 'left', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
              {t('comparisonTable')}
            </caption>
            <thead>
              <tr>
                {normalized.table.columns.map((column, index) => (
                  <th
                    key={`${column}-${index}`}
                    scope="col"
                    style={{
                      textAlign: 'left', padding: '8px 10px',
                      background: 'var(--dsw-alias-bg-layer-2)',
                      borderBottom: '1px solid var(--dsw-alias-border-l1)',
                    }}
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {normalized.table.rows.map((row, rowIndex) => (
                <tr key={`row-${rowIndex}`}>
                  {row.map((cell, columnIndex) => (
                    <td
                      key={`cell-${columnIndex}`}
                      style={{ padding: '7px 10px', borderBottom: '1px solid var(--dsw-alias-border-l1)' }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {normalized.cards.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px,1fr))', gap: 10, marginTop: 14 }}>
          {normalized.cards.map((card, index) => (
            <div
              key={`card-${index}`}
              style={{
                padding: '10px 12px', borderRadius: 10, background: toneSurface(card.tone),
                borderTop: `3px solid ${toneAccent(card.tone)}`, fontSize: 13,
              }}
            >
              <strong style={{ display: 'block', marginBottom: 4, color: 'var(--dsw-alias-label-primary)' }}>{card.title}</strong>
              <span style={{ lineHeight: 1.5, color: 'var(--dsw-alias-label-primary)' }}>{card.body}</span>
            </div>
          ))}
        </div>
      ) : null}

      {!hasContent ? <p style={{ color: 'var(--dsw-alias-label-secondary)' }}>{t('emptyCanvas')}</p> : null}
    </section>
  )
}

const library = buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent: Canvas })

/**
 * Contain a render crash and report it once. The code it guarded travels with
 * the state, so new code resets the boundary during render instead of remounting
 * the Renderer and interrupting a stream.
 */
class RendererErrorBoundary extends React.Component {
  state = { code: this.props.code, failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps(props, state) {
    return props.code === state.code ? null : { code: props.code, failed: false }
  }

  componentDidCatch(error) {
    this.props.onError({ message: typeof error?.message === 'string' ? error.message : String(error) })
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * Render a fence, preserving a readable source fallback for every failure.
 *
 * The observed code travels with the report so a stale error never outlives the
 * code it described, without a parent effect that could erase a fresh report.
 */
function OpenUIFenceContent({ code, streaming }) {
  const [reported, setReported] = useState(null)
  const [renderFailure, setRenderFailure] = useState(null)
  const hasSource = code.trim().length > 0
  const visibleError = resolveFenceError({ code, reported, renderFailure })
  const showEmptyNotice = !hasSource && !streaming && !visibleError

  return (
    <>
      <style>{FOCUS_STYLES}</style>
      {visibleError ? <ErrorNotice code={code} error={visibleError} /> : (
        <>
          {showEmptyNotice ? <ErrorNotice code={code} error={null} empty /> : null}
          {hasSource ? (
            <RendererErrorBoundary code={code} onError={error => setRenderFailure({ code, error })}>
              <Renderer
                response={code}
                library={library}
                isStreaming={streaming}
                onError={errors => setReported(previous => recordFenceErrors(previous, code, errors))}
              />
            </RendererErrorBoundary>
          ) : null}
        </>
      )}
    </>
  )
}

function createOpenUIFenceLayer(t) {
  return function OpenUIFenceLayer({ code, streaming }) {
    const sourceCode = typeof code === 'string' ? code : ''
    return (
      <FenceContext.Provider value={{ t, code: sourceCode }}>
        <OpenUIFenceContent code={sourceCode} streaming={Boolean(streaming)} />
      </FenceContext.Provider>
    )
  }
}

const plugin = {
  inject: ['slots', 'locale'],
  apply(ctx) {
    ctx.effect(
      () => ctx.locale.register('dsh-conversation-visually', {
        en: englishMessages.messages,
        zh: chineseMessages.messages,
      }),
      'dsh-conversation-visually: locale dictionaries',
    )
    const translate = ctx.locale.bind('dsh-conversation-visually')
    const OpenUIFenceLayer = createOpenUIFenceLayer(translate)
    const registerFence = (key, id) => {
      ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
        name: 'conversation.chat.markdown.fence',
        key,
        id,
        order: 5,
      }, OpenUIFenceLayer))
    }
    registerFence('openui-lang', 'dsh-conversation-visually/fence')
    registerFence('openui', 'dsh-conversation-visually/fence-short')
  },
}

export { plugin as default, plugin }
