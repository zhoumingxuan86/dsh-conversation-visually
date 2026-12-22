# 对话可视化 · conversation visually

[![npm version](https://img.shields.io/npm/v/dsh-conversation-visually)](https://www.npmjs.com/package/dsh-conversation-visually)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

简体中文 | [English](README.en.md)

> 一个 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件：把讲解类回答渲染成对话内嵌的可交互画布。

当你在 DeepSeek Harness 里问「什么是 X」「为什么…」「A 和 B 的区别」这类问题时，回答不再只是一段文字。插件会让模型在回答中插入一段结构化描述，DSH 的 Markdown 渲染层把它**就地替换**成一张可交互的画布——矢量架构图、对比表格、要点卡片，直接长在对话流里，不折叠、不藏在工具卡片后面。

画布是**流式逐块出现**的：模型边写，图、表、卡片就按语句顺序一块一块渲染出来，而不是等整段回答结束才一次性显示。

![对话可视化画布预览：带连线的分层框图、对比表格与要点卡片](docs/canvas-preview.png)

## 装什么、怎么装

### 前置条件

- DeepSeek Harness `>= 0.2.2-rc.2`
- 已配置可用的模型服务（画布内容由模型生成）

### 安装

本插件已发布到 npm，包名 `dsh-conversation-visually`。以下三种方式任选其一。

**方式一：命令行安装（通用）**

```bash
dsh plugin --profile <你的 profile 名> add dsh-conversation-visually
```

`<你的 profile 名>` 填你实际使用的 profile，例如 `desktop`、`web`、`tui`。这条命令会转发给 pnpm，把插件装进该 profile 的依赖。装完重启 DSH 生效。

不确定自己的 profile 名，可以看 `~/.dsh/profiles/` 下有哪些目录。

**方式二：从插件市场安装**

如果你的 DSH 装了插件市场（`dshmarket`），也可以在里面搜索包名 `dsh-conversation-visually` 一键安装。

> 插件市场本身是社区插件，不是 DSH 内置功能，需要先自行安装。没有装市场的话用方式一。

**方式三：从源码安装**

```bash
git clone https://github.com/zhoumingxuan86/dsh-conversation-visually.git
cd dsh-conversation-visually
npm install
```

然后把 profile 的依赖指向这个本地目录。

### 验证是否生效

安装后新开一个会话，问一个知识性问题，例如：

```
什么是数据中台？
```

如果回答里出现了带图层的架构图、对比表格和要点卡片，就说明安装成功。

## 会画出什么

一张画布可以同时容纳四类元素：

| 元素 | 说明 |
|---|---|
| **矢量架构图** | 分层框图，节点可点击查看细节，一张画布可放 1–3 张独立的图 |
| **图层切换** | 每张图可切换不同视角，比如「分层视图」和「价值视图」 |
| **对比表格** | 结构化罗列要素或对比差异 |
| **要点卡片** | 3–6 个彩色要点，用于收束结论 |

交互细节：

- 图层按钮支持方向键、`Home`、`End`
- 节点支持 `Enter` 和空格键展开
- 窄屏下图内可横向滚动，不压缩字号

## 什么时候会触发

插件注册了一个技能，模型在回答**教育、解释、科普、教学**性质的内容时会自动使用它：

- 定义类：什么是 X、X 是什么、名词解释
- 原理类：为什么、原理、机制、怎么工作、底层逻辑
- 对比类：X 和 Y 的区别、对比、优劣
- 方法流程类：怎么做、步骤、流程、指南
- 体系架构类：架构、组成、分层、生态

**执行类任务不会触发**——写代码、改文件、跑命令、查数据这类回答不需要画布。

是否加载技能、是否生成画布，最终由模型和宿主调度决定，不是硬性开关。你不需要任何特殊指令，正常提问即可。

## 隐私说明

- 画布渲染本身**不主动发起网络请求**，不读取任何密钥
- 回答内容仍由你配置的模型服务生成，模型调用是否联网取决于该服务
- 刷新页面、重开会话后，历史回答中的画布仍可正常渲染

画布内容由模型生成，可能出现不合法的结构。插件会尽量渲染能用的部分，跳过无效条目并显示提示；解析或渲染失败时，会显示错误说明和原始代码，正文文字不受影响。

## 许可与商用

本项目采用 **MIT 许可证**，允许商用。完整条款见 [LICENSE](LICENSE)。

### 第三方组件

本插件依赖以下开源项目，均为 MIT 许可证，同样允许商用：

| 组件 | 版本 | 许可证 | 版权 |
|---|---|---|---|
| [@openuidev/lang-core](https://github.com/thesysdev/openui) | 1.3.0 | MIT | Copyright (c) 2011-2024 Thesys Inc. |
| [@openuidev/react-lang](https://github.com/thesysdev/openui) | 1.3.0 | MIT | Copyright (c) 2011-2024 Thesys Inc. |
| [zod](https://github.com/colinhacks/zod) | 4.6.6 | MIT | Copyright (c) 2025 Colin McDonnell |

### 商用时需要注意

MIT 许可证允许商业使用、修改、分发和再许可，但有一项义务：**必须保留原版权声明和许可声明**。

具体到本项目，如果你把插件打包进商业产品分发：

1. 保留本项目 [LICENSE](LICENSE) 中的版权声明
2. 保留上述第三方组件的版权声明——`node_modules` 中每个包的 `LICENSE` 文件不要删除
3. 若你对代码做了修改，无需公开修改后的源码（MIT 不是 copyleft）

如果只是**内部使用**（公司内部部署 DSH 并安装本插件），通常不涉及分发，上述义务不适用。

> 以上为对 MIT 条款的通俗说明，不构成法律意见。商业分发前建议请法务确认。
