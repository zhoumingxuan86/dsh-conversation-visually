/**
 * Local stand-in for `react/jsx-runtime`.
 *
 * DSH's browser module table is only known to provide bare `react`; a subpath
 * like `react/jsx-runtime` is not guaranteed to resolve. This shim implements
 * the same three entry points on top of the host's React instance, so the
 * bundle depends on `react` alone and can never end up with a second copy.
 */
const React = require('react')

const Fragment = React.Fragment

function normalize(props, key) {
  const source = props || {}
  const { children, ...rest } = source
  if (key !== undefined) rest.key = key
  return { rest, children }
}

exports.Fragment = Fragment

exports.jsx = function jsx(type, props, key) {
  const { rest, children } = normalize(props, key)
  return children === undefined
    ? React.createElement(type, rest)
    : React.createElement(type, rest, children)
}

exports.jsxs = exports.jsx

exports.jsxDEV = function jsxDEV(type, props, key) {
  return exports.jsx(type, props, key)
}
