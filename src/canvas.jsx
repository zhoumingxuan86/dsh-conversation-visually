/**
 * The renderer for a `Canvas` program: title, diagrams, table and cards.
 *
 * The model writes data, never markup, so every element below is one of our own
 * components and a program can only contribute text.
 */
import { normalizeCanvasProps } from '../lib/canvas-data.js'
import { DiagramFigure } from './diagram-figure.jsx'
import { useFence } from './fence-context.js'
import { describeIssues } from './messages.js'
import { cardStyle, styles } from './styles.js'

/** The collapsible original program, offered by every fallback. */
export function SourceDetails() {
  const { t, code } = useFence()
  return (
    <details style={styles.source.details}>
      <summary style={styles.source.summary}>{t('viewSource')}</summary>
      <pre style={styles.sourcePre}><code>{code || t('emptySource')}</code></pre>
    </details>
  )
}

/** Name what actually went wrong, instead of reciting every possible repair. */
function ContentWarning({ issues }) {
  const { t } = useFence()
  if (!issues.length) return null
  return (
    <div role="note" data-conversation-visually-warning data-issues={issues.join(',')} style={{ ...styles.note, ...styles.warning }}>
      <strong>{t('partialWarningTitle')}</strong>
      <ul style={styles.noteList}>
        {describeIssues(issues, t).map(line => <li key={line}>{line}</li>)}
      </ul>
      <SourceDetails />
    </div>
  )
}

function ComparisonTable({ table }) {
  const { t } = useFence()
  return (
    <div style={styles.tableWrap}>
      <table style={styles.table}>
        <caption style={styles.tableCaption}>{t('comparisonTable')}</caption>
        <thead>
          <tr>
            {table.columns.map((column, index) => (
              <th key={`${column}-${index}`} scope="col" style={styles.tableHead}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={`row-${rowIndex}`}>
              {row.map((cell, columnIndex) => (
                <td key={`cell-${columnIndex}`} style={styles.tableCell}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function KeyPointCards({ cards }) {
  return (
    <div style={styles.cards}>
      {cards.map((card, index) => (
        <div key={`card-${index}`} style={cardStyle(card.tone)}>
          <strong style={styles.cardTitle}>{card.title}</strong>
          <span style={styles.cardBody}>{card.body}</span>
        </div>
      ))}
    </div>
  )
}

export function Canvas({ props }) {
  const { t } = useFence()
  const canvas = normalizeCanvasProps(props)
  const { diagrams, table, cards } = canvas
  const hasContent = Boolean(diagrams.length || table?.columns.length || cards.length)

  return (
    <section data-conversation-visually="1" style={styles.canvas}>
      <h2 style={styles.canvasTitle}>{canvas.title || t('canvasTitle')}</h2>
      {canvas.subtitle ? <p style={styles.subtitle}>{canvas.subtitle}</p> : null}

      <ContentWarning issues={canvas.issues} />

      {diagrams.length ? (
        <div style={styles.diagrams}>
          {diagrams.map((diagram, index) => (
            <DiagramFigure key={`${index}-${diagram.title}`} diagram={diagram} index={index} count={diagrams.length} />
          ))}
        </div>
      ) : null}

      {table?.columns.length ? <ComparisonTable table={table} /> : null}
      {cards.length ? <KeyPointCards cards={cards} /> : null}
      {hasContent ? null : <p style={styles.muted}>{t('emptyCanvas')}</p>}
    </section>
  )
}
