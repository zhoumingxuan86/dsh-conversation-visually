/**
 * One titled figure plus its layer switcher, following the WAI-ARIA tabs
 * pattern: a single tab stop, arrow keys between layers, Home/End to the ends.
 */
import { useId, useRef, useState } from 'react'
import { Diagram } from './diagram.jsx'
import { useFence } from './fence-context.js'
import { styles } from './styles.js'

const sanitizeIdentifier = identifier => identifier.replace(/[^a-zA-Z0-9_-]/g, '')

/** Where a navigation key sends the selection, or null if it is not one. */
function tabTarget(key, index, count) {
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

function LayerTabs({ layers, currentIndex, identifier, panelId, onSelect }) {
  const tabReferences = useRef([])

  const select = (index, moveFocus) => {
    onSelect(index)
    if (moveFocus) tabReferences.current[index]?.focus()
  }

  return (
    <div role="tablist" style={styles.tabList}>
      {layers.map((layer, index) => (
        <button
          key={`${layer.id}-${index}`}
          ref={element => { tabReferences.current[index] = element }}
          id={`cv-tab-${identifier}-${index}`}
          role="tab"
          aria-selected={index === currentIndex}
          aria-controls={panelId}
          tabIndex={index === currentIndex ? 0 : -1}
          onClick={() => select(index, false)}
          onKeyDown={event => {
            const next = tabTarget(event.key, index, layers.length)
            if (next === null) return
            event.preventDefault()
            select(next, true)
          }}
          style={{ ...styles.tab, ...(index === currentIndex ? styles.tabActive : styles.tabIdle) }}
        >
          {layer.name}
        </button>
      ))}
    </div>
  )
}

export function DiagramFigure({ diagram, index, count }) {
  const { t } = useFence()
  const [layerIndex, setLayerIndex] = useState(0)
  const identifier = sanitizeIdentifier(useId())
  const panelId = `cv-panel-${identifier}`
  const { layers } = diagram
  // A shrinking layer list must not leave the panel pointing past the end.
  const currentIndex = Math.min(layerIndex, Math.max(0, layers.length - 1))
  const layer = layers[currentIndex] ?? null
  const hasTabs = layers.length > 1

  return (
    <figure style={styles.figure}>
      <figcaption style={styles.figcaption}>
        <span style={styles.figureTitle}>
          {count > 1 ? `${t('figureLabel')} ${index + 1}. ` : ''}
          {diagram.title || t('untitledDiagram')}
        </span>
        {diagram.caption ? <span style={styles.figureCaption}>{diagram.caption}</span> : null}
      </figcaption>

      {hasTabs ? (
        <LayerTabs
          layers={layers}
          currentIndex={currentIndex}
          identifier={identifier}
          panelId={panelId}
          onSelect={setLayerIndex}
        />
      ) : null}

      {layer ? (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={hasTabs ? `cv-tab-${identifier}-${currentIndex}` : undefined}
        >
          {layer.summary ? <p style={styles.layerSummary}>{layer.summary}</p> : null}
          <Diagram key={`${layer.id}-${currentIndex}`} layer={layer} identifier={identifier} />
        </div>
      ) : null}
    </figure>
  )
}
