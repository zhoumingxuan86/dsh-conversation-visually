/** The failure notice for one fence, with the program offered for copying. */
import { SourceDetails } from './canvas.jsx'
import { useFence } from './fence-context.js'
import { styles } from './styles.js'

export function ErrorNotice({ error, empty = false }) {
  const { t } = useFence()
  const detail = typeof error?.message === 'string' ? error.message : ''
  return (
    <section role="alert" data-conversation-visually-error style={styles.error}>
      <strong style={styles.errorTitle}>{t(empty ? 'emptyFenceTitle' : 'renderErrorTitle')}</strong>
      <div>{t(empty ? 'emptyFenceBody' : 'renderErrorBody')}</div>
      {detail ? <div style={styles.errorDetail}>{detail}</div> : null}
      <SourceDetails />
    </section>
  )
}
