# 开发与维护

本文件面向修改本插件的开发者。用户向说明见 [README.md](../README.md)。

## 目录结构

```
lib/             运行时文件（发布内容）
  index.js          Host 入口：注册技能与语法资源
  client.js         Client 产物，由 src/ 构建，不要手改
  openui-library.js Canvas 组件库与提示词配置
  canvas-data.js    属性归一化与边几何
  layouts.js        布局定义、几何与绘图提示（单一来源）
src/             仅 Client 的待构建源码
  index.jsx         围栏外壳：错误处理与插件装配
  canvas.jsx        Canvas 渲染：标题、图、表、卡片、源码折叠块
  diagram-figure.jsx 图表容器与图层切换标签
  diagram.jsx       单层矢量图：装饰、连线、节点
  error-notice.jsx  解析/渲染失败提示
  styles.js         色调与全部内联样式（唯一命名主题变量的文件）
  messages.js       修复类别到文案键的映射
  fence-context.js  围栏内共享的 t 与源码
  fence-state.js    围栏错误状态
references/      技能语法规范（生成物）
docs/            插件详情页文档与预览图
locale/          中英文案与详情页元数据
```

Client 源码按职责拆分：`index.jsx` 只管围栏与插件，视觉组件不碰注册逻辑。主题变量集中在 `styles.js`，`verify` 会检查其他文件不再出现 `--dsw-alias-*`，因此换配色是改一个文件的事。

## 构建与验证

```bash
npm run build            # 用 esbuild 重新打包 lib/client.js（React 由 DSH 模块表提供）
npm run build:reference  # 按当前 OpenUI 版本重新生成 references/openui-lang.md
npm run verify           # 回归检查：生成物同步、数据修复、布局、几何、提示词、遥测、Lang 解析与端到端渲染
```

修改渲染器请编辑 `src/` 下对应模块；修改组件库或提示词配置请编辑 `lib/openui-library.js`；新增布局请编辑 `lib/layouts.js`（表里加一项即可，schema 枚举、归一化、提示词和绘制提示都从它派生）。改完必须重新 build 并 verify。

`verify.mjs` 第 12 组会加载真正的 `lib/client.js` 产物、注册真正的围栏组件并渲染，因此导入写错或组件丢失无法通过验证。

## 语法规范文件

`references/openui-lang.md` 是**生成物**，由 `npm run build:reference` 产生，不要手改。它是模型运行时要读的文件，因此只保留模型需要的内容：OpenUI 生成的语法规则，加上本插件的业务约束。维护说明写在本文件里，不写进规范文件。

生成流程：

1. `build-reference.mjs` 调用 `@openuidev/lang-core` 的 `generateSystemPrompt`，传入本插件的 `Canvas` 组件库，得到一段面向模型的提示词。
2. `reference-document.mjs` 以 `additionalRules` 的第一条为界，把这段提示词切成两段：前面是 OpenUI 的通用语法，后面是本插件补充的规则。
3. 拼装成最终文档，开头只留一行版本号。

上游提示词结构变化时，第 2 步找不到分界标记会直接抛错，而不是生成一份错位的规范。这是有意为之：宁可构建失败，也不要让模型读到错误的规则。

修改 `Canvas` 组件签名或 `additionalRules` 后必须重新生成：

```bash
npm run build:reference && npm run verify
```

`verify` 会逐字比较规范文件与生成函数的输出，不一致即失败。

## 升级 OpenUI 时

通常执行以下命令：

```bash
npm install @openuidev/lang-core@latest @openuidev/react-lang@latest
npm run build:reference && npm run build && npm run verify
```

`verify` 会逐字比较参考文档和客户端构建产物；忘记重新生成会失败。如果上游提示词结构变化导致生成适配失效，检查也会失败，此时需要修改适配代码，而不是假定升级永远无需改代码。

## 关于遥测

`@openuidev/lang-core` 的运行时遥测默认关闭，需要显式设置 `OPENUI_RUNTIME_TELEMETRY_ENABLED` 才会启用，浏览器环境下自动跳过。本插件不会开启该开关，`verify.mjs` 会检查自有源码和构建产物。OpenUI 包安装阶段具有独立遥测机制，可用其文档所述的 `OPENUI_TELEMETRY_DISABLED=1` 或 `DO_NOT_TRACK=1` 禁用；这不属于画布渲染时的网络行为。

## 详情页文档

`locale/*.json` 的 `meta.detail` 指向详情页文档，该文档按规范只含一行图片：

- `docs/DETAIL.md` → `docs/preview.svg`（英文）
- `docs/DETAIL.zh.md` → `docs/preview.svg`（中文）

预览图为 640×300 的自包含 SVG，不含 `text` 元素，因此两种语言共用一张。功能与用法写在 `meta.description` 里，不写进详情文档。
