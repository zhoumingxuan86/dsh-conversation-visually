import { promptOptions } from './lib/openui-library.js'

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

本文件由插件构建脚本根据 \`@openuidev/lang-core@${langCoreVersion}\` 生成，描述该版本接受的 OpenUI Lang 语法与本插件的 \`Canvas\` 组件签名。**升级 OpenUI 依赖后请重新生成并验证本文件**（见文末）。

${specification}

## 本插件的额外要求

${rules}

## 如何更新本文件

升级 \`@openuidev/lang-core\` 或修改 \`Canvas\` 组件后，在插件源码目录运行：

\`\`\`bash
npm run build:reference
npm run verify
\`\`\`

\`verify\` 会使用同一生成函数比较完整文档；内容过期或上游提示词结构无法识别时都会失败，此时需要检查生成适配代码。
`
}
