/**
 * Error-state selection for one Markdown fence.
 *
 * The Renderer reports parser errors from a passive effect, which runs before
 * the parent's effects. A parent effect that cleared errors on `code` changes
 * therefore erased a freshly reported error, and the Renderer's own dedupe kept
 * it from being reported again. Keeping the observed code next to the errors
 * makes staleness a render-time decision instead of an ordering race.
 */

/** Stable identity for a reported error list, so unchanged reports do not re-render. */
export function errorSignature(errors) {
  if (!Array.isArray(errors) || errors.length === 0) return ''
  return errors
    .map(error => `${error?.source ?? ''}:${error?.code ?? ''}:${error?.message ?? ''}`)
    .join('\u0000')
}

/** Record a parser report without replacing an equivalent one. */
export function recordFenceErrors(previous, code, errors) {
  const next = Array.isArray(errors) ? errors : []
  if (previous && previous.code === code && previous.signature === errorSignature(next)) return previous
  return { code, errors: next, signature: errorSignature(next) }
}

/**
 * Pick the error to display for the current code, or null to render normally.
 * A report recorded for different code is stale and must not block rendering.
 */
export function resolveFenceError({ code, reported, renderFailure }) {
  if (renderFailure && renderFailure.code === code && renderFailure.error) return renderFailure.error
  if (reported && reported.code === code && Array.isArray(reported.errors)) return reported.errors[0] ?? null
  return null
}
