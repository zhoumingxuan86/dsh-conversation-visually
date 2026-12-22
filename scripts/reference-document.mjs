import { promptOptions } from '../src/host/openui-library.js'

/** Build the canonical reference document used by both generation and verification. */
export function createReferenceDocument({ generatedPrompt, langCoreVersion }) {
  if (typeof generatedPrompt !== 'string' || !generatedPrompt) {
    throw new Error('Cannot build the reference without generated OpenUI prompt content.')
  }
  if (typeof langCoreVersion !== 'string' || !langCoreVersion) {
    throw new Error('Cannot build the reference without the @openuidev/lang-core version.')
  }

  const firstRule = promptOptions.additionalRules[0]
  const marker = `\n- ${firstRule}`
  const markerIndex = generatedPrompt.indexOf(marker)
  if (markerIndex === -1) {
    throw new Error(`The generated OpenUI prompt does not contain the expected rules marker: ${firstRule}`)
  }

  const specification = generatedPrompt.slice(0, markerIndex).trimEnd()
  const rules = generatedPrompt.slice(markerIndex + 1).trim()

  return `# OpenUI Lang 语法与 Canvas 组件规范

生成自 \`@openuidev/lang-core@${langCoreVersion}\`。

${specification}

## Canvas 使用要求

${rules}
`
}
