/**
 * Error-state selection for one Markdown fence.
 *
 * Each report carries the code it describes, so whether it is still current is
 * decided while rendering rather than by effect ordering. The Renderer reports
 * parser errors from a passive effect, which runs before the parent's effects.
 */

const sameError = (left, right) => left?.source === right?.source
  && left?.code === right?.code
  && left?.message === right?.message

/** Snapshot a parser report, keeping the previous object when nothing changed. */
export function recordFenceErrors(previous, code, errors) {
  const next = Array.isArray(errors) ? [...errors] : []
  const unchanged = Array.isArray(previous?.errors)
    && previous.code === code
    && previous.errors.length === next.length
    && previous.errors.every((error, index) => sameError(error, next[index]))
  return unchanged ? previous : { code, errors: next }
}

/**
 * Pick the error to display for the current code, or null to render normally.
 * A report recorded for different code is stale and does not block rendering.
 */
export function resolveFenceError({ code, reported, renderFailure }) {
  if (renderFailure?.code === code && renderFailure.error) return renderFailure.error
  if (reported?.code === code) return reported.errors[0] ?? null
  return null
}
