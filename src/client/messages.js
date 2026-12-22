/**
 * The locale message for each repair the normalizer can report.
 *
 * One message can cover several issue ids: `invalid-table` and
 * `table-column-mismatch` both read as "some rows did not fit the header".
 * `scripts/verify.mjs` requires an entry for every id in `CANVAS_ISSUES` and a
 * definition for every key in both dictionaries.
 */

import { CANVAS_ISSUES } from '../host/canvas-data.js'

const MESSAGE_KEYS = {
  [CANVAS_ISSUES.INVALID_DIAGRAMS]: 'issueInvalidDiagram',
  [CANVAS_ISSUES.INVALID_DIAGRAM]: 'issueInvalidDiagram',
  [CANVAS_ISSUES.INVALID_LAYERS]: 'issueInvalidLayer',
  [CANVAS_ISSUES.INVALID_LAYER]: 'issueInvalidLayer',
  [CANVAS_ISSUES.INVALID_NODES]: 'issueInvalidNode',
  [CANVAS_ISSUES.INVALID_NODE]: 'issueInvalidNode',
  [CANVAS_ISSUES.DUPLICATE_NODE_ID]: 'issueDuplicateNode',
  [CANVAS_ISSUES.INVALID_EDGES]: 'issueInvalidEdge',
  [CANVAS_ISSUES.INVALID_EDGE]: 'issueInvalidEdge',
  [CANVAS_ISSUES.DANGLING_EDGE]: 'issueDanglingEdge',
  [CANVAS_ISSUES.INVALID_TABLE]: 'issueInvalidTable',
  [CANVAS_ISSUES.INVALID_TABLE_ROW]: 'issueTableRow',
  [CANVAS_ISSUES.TABLE_COLUMN_MISMATCH]: 'issueTableRow',
  [CANVAS_ISSUES.INVALID_CARDS]: 'issueInvalidCard',
  [CANVAS_ISSUES.INVALID_CARD]: 'issueInvalidCard',
}

export const ISSUE_MESSAGE_KEYS = Object.freeze(MESSAGE_KEYS)

/**
 * Describe the observed repairs, in the order they were found, without repeats.
 * Falls back to one generic line if the ids carry no message of their own.
 */
export function describeIssues(issues, t) {
  const keys = new Set(issues.map(issue => MESSAGE_KEYS[issue]).filter(Boolean))
  return keys.size > 0 ? [...keys].map(key => t(key)) : [t('partialWarningBody')]
}
