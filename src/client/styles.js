/**
 * Palette and inline styles for the canvas.
 *
 * Every DSH theme token in the Client is named in this module, so the JSX stays
 * about structure and a palette change is a one-file edit. `verify.mjs` enforces
 * that no other module names a token.
 */

/**
 * Node and card accents, keyed by the `tone` a program declares.
 *
 * Null-prototype, because `tone` comes from model output: a plain object would
 * answer for inherited keys like `constructor` or `__proto__` and let a
 * non-colour value reach the CSS.
 */
const ACCENTS = Object.assign(Object.create(null), {
  blue: '#2563eb', green: '#059669', amber: '#d97706', violet: '#7c3aed', slate: '#475569',
})
const DEFAULT_TONE = 'blue'

/** The accent for a declared tone, falling back to the default. */
export function toneAccent(tone) {
  return ACCENTS[typeof tone === 'string' && tone in ACCENTS ? tone : DEFAULT_TONE]
}

/** A tinted background mixed from the accent, so cards follow the theme. */
export function toneSurface(tone) {
  return `color-mix(in srgb, ${toneAccent(tone)} 14%, var(--dsw-alias-bg-layer-1))`
}

const HAIRLINE = '1px solid var(--dsw-alias-border-l1)'
const MUTED = 'var(--dsw-alias-label-secondary)'
const BODY = 'var(--dsw-alias-label-primary)'
const ACCENT = 'var(--dsw-alias-brand-primary)'
const PANEL = 'var(--dsw-alias-bg-layer-2)'

export const styles = {
  focus: `
[data-conversation-visually="1"] button:focus-visible,
[data-conversation-visually="1"] [role="region"]:focus-visible,
[data-conversation-visually-error] summary:focus-visible,
[data-conversation-visually-warning] summary:focus-visible {
  outline: 2px solid ${ACCENT};
  outline-offset: 2px;
}
[data-conversation-visually="1"] svg g[role="button"]:focus-visible rect {
  stroke: ${ACCENT};
  stroke-width: 3px;
}
`,
  canvas: {
    margin: '10px 0', padding: 16, border: HAIRLINE, borderRadius: 14,
    background: 'var(--dsw-alias-bg-layer-1)', color: BODY, fontFamily: 'inherit',
  },
  canvasTitle: { margin: '0 0 4px', fontSize: 18 },
  subtitle: { margin: '0 0 12px', fontSize: 13, color: MUTED },
  diagrams: { marginTop: 8 },
  muted: { color: MUTED },

  source: { details: { marginTop: 8 }, summary: { cursor: 'pointer', color: BODY } },
  sourcePre: {
    margin: '8px 0 0', padding: 12, maxHeight: 260, overflow: 'auto',
    border: HAIRLINE, borderRadius: 8, background: PANEL, color: BODY,
    fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
  },

  // Warnings and the node detail panel share one box and differ only in their
  // rule colour, so each names its own full border-left.
  note: {
    margin: '10px 0', padding: '8px 12px', borderRadius: 8,
    background: PANEL, color: BODY, fontSize: 13, lineHeight: 1.5,
  },
  warning: { borderLeft: '3px solid var(--dsw-alias-state-warn-primary)' },
  nodeDetails: { marginTop: 8, borderLeft: `3px solid ${ACCENT}` },
  noteList: { margin: '6px 0 0', paddingLeft: 18 },

  error: {
    margin: '10px 0', padding: 16, borderRadius: 12,
    border: '1px solid var(--dsw-alias-state-error-primary)',
    background: 'var(--dsw-alias-bg-layer-1)', color: BODY,
    fontFamily: 'inherit', fontSize: 13, lineHeight: 1.5,
  },
  errorTitle: { display: 'block', marginBottom: 4 },
  errorDetail: { marginTop: 6, color: MUTED },

  figure: { margin: '0 0 16px' },
  figcaption: { marginBottom: 6 },
  figureTitle: { fontSize: 14, fontWeight: 600 },
  figureCaption: { display: 'block', marginTop: 2, fontSize: 12, color: MUTED },
  layerSummary: { margin: '4px 0 8px', fontSize: 13, color: MUTED },

  tabList: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  tab: { cursor: 'pointer', padding: '5px 11px', borderRadius: 999, fontSize: 12, color: BODY },
  tabActive: {
    border: `1px solid ${ACCENT}`,
    background: `color-mix(in srgb, ${ACCENT} 18%, var(--dsw-alias-bg-layer-1))`,
    fontWeight: 600,
  },
  tabIdle: { border: HAIRLINE, background: PANEL, fontWeight: 400 },

  scrollRegion: { overflowX: 'auto', borderRadius: 12 },
  // The `width="100%"` attribute already stretches the drawing.
  svg: { display: 'block', background: PANEL, borderRadius: 12 },
  svgRing: { fill: 'none', stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 1.4, strokeDasharray: '4 5' },
  svgSpine: { stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 2 },
  svgEdge: { stroke: MUTED, strokeWidth: 1.6 },
  svgEdgeLabel: { fontSize: 11, fill: MUTED },
  svgNode: { cursor: 'pointer' },
  svgArrowHead: { fill: MUTED },
  svgNodeLabel: { fontSize: 12, fontWeight: 600, fill: BODY },
  svgOrdinal: { fontSize: 10, fontWeight: 600, fill: MUTED },
  svgSpineLabel: { fontSize: 11, fontWeight: 600, fill: MUTED },
  svgSpineDot: { stroke: PANEL, strokeWidth: 2 },
  /** Selection outline: the colour and the width that makes it visible. */
  selectedStroke: ACCENT,
  selectedStrokeWidth: 3,
  idleStrokeWidth: 1.5,

  tableWrap: { marginTop: 14, overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13, border: HAIRLINE },
  tableCaption: { marginBottom: 6, textAlign: 'left', fontSize: 12, color: MUTED },
  tableHead: { textAlign: 'left', padding: '8px 10px', background: PANEL, borderBottom: HAIRLINE },
  tableCell: { padding: '7px 10px', borderBottom: HAIRLINE },

  cards: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px,1fr))', gap: 10, marginTop: 14 },
  cardTitle: { display: 'block', marginBottom: 4, color: BODY },
  cardBody: { lineHeight: 1.5, color: BODY },
}

/** Per-card style, since the tint and top rule follow the card's tone. */
export function cardStyle(tone) {
  return {
    padding: '10px 12px',
    borderRadius: 10,
    background: toneSurface(tone),
    borderTop: `3px solid ${toneAccent(tone)}`,
    fontSize: 13,
  }
}
