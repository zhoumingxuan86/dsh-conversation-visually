/**
 * Client half of the dsh-conversation-visually bundle.
 *
 * Intercepts ```openui-lang fences in the chat Markdown flow and renders them
 * with the OpenUI React renderer against our fixed `Canvas` component library.
 * No Gateway, no API key, no network.
 *
 * This module is the fence shell — parse and render failure handling plus the
 * plugin wiring. The visual components live in `canvas.jsx` and below.
 */
import { Component, useState } from 'react'
import { Renderer, defineComponent, createLibrary } from '@openuidev/react-lang'
import { buildOpenUILibrary } from '../host/openui-library.js'
import { Canvas } from './canvas.jsx'
import { ErrorNotice } from './error-notice.jsx'
import { FenceContext, useFence } from './fence-context.js'
import { recordFenceErrors, resolveFenceError } from './fence-state.js'
import { styles } from './styles.js'
import englishMessages from '../../locale/en.json'
import chineseMessages from '../../locale/zh.json'

const library = buildOpenUILibrary({ defineComponent, createLibrary, canvasComponent: Canvas })

/**
 * Contain a render crash and report it once. The state carries the code it
 * guards, so new code resets the boundary during render and the Renderer keeps
 * its instance across streamed updates.
 */
class RendererErrorBoundary extends Component {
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
 * Render one fence, keeping a readable source fallback for every failure.
 *
 * Every report carries the code it describes, so an error disappears together
 * with the code it referred to.
 */
function FenceContent({ code, streaming }) {
  const { t } = useFence()
  const [reported, setReported] = useState(null)
  const [renderFailure, setRenderFailure] = useState(null)
  const error = resolveFenceError({ code, reported, renderFailure })

  if (error) return <ErrorNotice error={error} />
  if (!code.trim()) return streaming ? null : <ErrorNotice empty />

  return (
    <RendererErrorBoundary code={code} onError={next => setRenderFailure({ code, error: next })}>
      <Renderer
        response={code}
        library={library}
        isStreaming={streaming}
        onError={errors => setReported(previous => recordFenceErrors(previous, code, errors))}
      />
    </RendererErrorBoundary>
  )
}

/** The fence component DSH mounts for each `openui-lang` block. */
function createFenceLayer(t) {
  return function OpenUIFenceLayer({ code, streaming }) {
    const source = typeof code === 'string' ? code : ''
    return (
      <FenceContext.Provider value={{ t, code: source }}>
        <style>{styles.focus}</style>
        <FenceContent code={source} streaming={Boolean(streaming)} />
      </FenceContext.Provider>
    )
  }
}

/** Fence keys this bundle owns, with the slot id suffix each one registers under. */
const FENCES = [
  { key: 'openui-lang', id: 'dsh-conversation-visually/fence' },
  { key: 'openui', id: 'dsh-conversation-visually/fence-short' },
]

const SLOT = 'conversation.chat.markdown.fence'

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
    const FenceLayer = createFenceLayer(ctx.locale.bind('dsh-conversation-visually'))
    ctx.slots.inject(SLOT, () => {
      for (const { key, id } of FENCES) {
        ctx.slots.register({ name: SLOT, key, id, order: 5 }, FenceLayer)
      }
    })
  },
}

export { plugin as default, plugin }
