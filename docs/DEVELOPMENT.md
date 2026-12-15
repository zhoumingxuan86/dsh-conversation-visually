# 开发与维护

本文件面向修改本插件的开发者。用户向说明见 [README.md](../README.md)。

## 目录结构

```
lib/             运行时文件（发布内容）
  index.js       Host 入口：注册技能与语法资源
  client.js      Client 产物，由 src/ 构建，不要手改
  openui-library.js  Canvas 组件库与提示词配置
  canvas-data.js 几何计算与属性归一化
src/             仅 Client 的待构建源码
  index.jsx      渲染器主入口
  fence-state.js 围栏错误状态
  jsx-runtime-shim.js
references/      技能语法规范（生成物）
docs/            插件详情页文档与预览图
locale/          中英文案与详情页元数据
```

## 构建与验证

```bash
npm run build            # 用 esbuild 重新打包 lib/client.js（React 由 DSH 模块表提供）
npm run build:reference  # 按当前 OpenUI 版本重新生成 references/openui-lang.md
npm run verify           # 回归检查：完整生成物同步、数据修复、几何、提示词、遥测与 Lang 解析
```

修改渲染器请编辑 `src/index.jsx`；修改组件库或提示词配置请编辑 `lib/openui-library.js`。改完必须重新 build 并 verify。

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
