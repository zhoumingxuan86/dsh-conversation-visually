/**
 * Host half of the dsh-conversation-visually bundle.
 *
 * Registers one skill that teaches the model OpenUI Lang for our fixed
 * `Canvas` component library. The model answers with normal prose plus one or more
 * ```openui-lang fenced program; the Client renders that fence with the OpenUI
 * React renderer. Runs entirely locally, with no network access.
 *
 * The syntax reference lives in `references/openui-lang.md` beside this module,
 * regenerated from the installed OpenUI version by `npm run build`. The skill
 * body states when to use the canvas and which resource to read.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

export const name = 'dsh-conversation-visually'

export const inject = ['skills']

/**
 * The reference sits beside this module, so no package-root search is needed:
 * `build.mjs` copies this file to `lib/index.js` and writes the reference to
 * `lib/references/`, which keeps the two together in both the checkout and the
 * published package.
 */
export const SKILL_RESOURCE_PATH = 'openui-lang.md'
export const SKILL_RESOURCE_BASE = Object.freeze({
  kind: 'directory',
  path: join(dirname(fileURLToPath(import.meta.url)), 'references'),
})

/** Skill body: trigger conditions plus the pointer to the syntax reference. */
const SKILL_BODY = `
# 对话可视化（dsh-conversation-visually）

当你的回答带教育、科普、解释、讲解性质时，可以用 \`\`\`openui-lang 围栏代码块把内容画出来。DSH 会把每个围栏渲染成对话内嵌的可交互画布：可切换图层的矢量架构图（点节点看细节）+ 对比表格 + 要点卡片。用不用、用几个，由你根据内容决定。

## 何时使用

回答的核心价值是"让用户理解某个知识"时适用：

- 显式词：讲解、解释、说说、图解、介绍、科普、梳理、拆解、explain、walk me through
- 定义类：什么是 X、X 是什么、名词解释
- 原理类：为什么、原理、机制、怎么工作、底层逻辑
- 对比类：X 和 Y 的区别、对比、优劣、选哪个
- 方法/流程类：怎么做、步骤、流程、指南、入门
- 体系/架构类：架构、组成、分层、生态、全景
- 更广义：任何教育、知识、教学、答疑、深度解读性质的回答

不适用：纯执行任务（写代码、改文件、跑命令、查数据）、闲聊问候、翻译润色、用户明确要求纯文字。

## 先读语法规范

输出代码块前，读取 \`${SKILL_RESOURCE_PATH}\`。该路径相对于本技能的资源根目录，不要重复添加 references 目录。

按其中的 Syntax Rules、\`Canvas\` 签名与示例书写。

文件缺失或读取失败时，只回答文字。

## 怎么用

正文照常写，需要时插入 \`\`\`openui-lang 代码块。代码块里只写程序，不写解释文字；画布已经呈现的内容，正文不必逐条复述。一轮回答可以有多个代码块，每个独立渲染。
`.trim()

/** Confirm the generated syntax reference is readable, or report why not. */
function referenceStatus() {
  const path = join(SKILL_RESOURCE_BASE.path, SKILL_RESOURCE_PATH)
  try {
    readFileSync(path, 'utf8')
    return { ok: true }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

export function apply(ctx) {
  const status = referenceStatus()

  ctx.skills.register({
    name: 'dsh-conversation-visually',
    description: 'Use whenever the answer is educational / explanatory / knowledge-sharing: definitions ("什么是 X"), principles ("为什么"/"原理"), comparisons ("X 与 Y 区别"), architecture, processes/guides, or any 讲解/解释/科普/教学 request. May render an interactive illustrated canvas via ```openui-lang fenced Canvas programs (switchable diagram layers, table, key-point cards).',
    whenToUse: 'The answer teaches or explains a concept to the user, not when merely executing a task.',
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'bundled',
    resourceBase: SKILL_RESOURCE_BASE,
    content: SKILL_BODY,
  })

  if (!status.ok) {
    ctx.logger?.warn?.(`dsh-conversation-visually: lib/references/openui-lang.md is missing (${status.reason}); run "npm run build"`)
  }
}
