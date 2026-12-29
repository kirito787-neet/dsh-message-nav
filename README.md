# dsh-message-nav

**DeepSeek Harness（DSH）插件：在当前会话左手边显示「上下文预览」**——把这一场对话里你发过的每条提问列成贴边刻度列，鼠标悬浮原地展开完整列表，点击任意一条平滑跳转到对应轮次；更早的历史没加载时会显示「正在加载更早消息…」并自动翻页补拉。

![version](https://img.shields.io/badge/version-0.1.4-2f6feb) ![license](https://img.shields.io/badge/license-MIT-3fb950) ![platform](https://img.shields.io/badge/platform-DSH%20Web%20%7C%20DSH%20Desktop-lightgrey)

> **非官方开源插件**：dsh-message-nav 是 DeepSeek Harness 的社区扩展，与 DeepSeek 官方及其团队无隶属关系，也未经其背书或赞助。插件只在浏览器端读取当前会话界面已渲染的轮次数据，不修改 DSH 本体、不上传任何内容；"DeepSeek Harness"、"DSH" 等名称与资源归其权利人所有。请自行评估使用风险并遵守相关服务条款。

功能参考自 **WorkDaddy-M87** 的「消息导航 / 会话消息索引」（左侧提问定位条），针对 DSH 用官方客户端插件 API 重写实现。

## 它长什么样

- **收起态**：贴着侧边栏右缘（对话区左边界 + 8px）的一条透明刻度列，按轮次数量自适应高度并垂直居中（超过 20 轮时均匀抽样 20 个刻度覆盖全部轮次）；每轮提问一个 7px 短横刻度，当前阅读到的轮次刻度加长到 12px 并跟随主题强调色。
- **悬浮展开**：鼠标移到刻度列上，原地向右展开用户提问列表面板（**不做滑动/淡入动画**，移开约 120ms 后收起）；每行 32px，左侧是刻度，右侧是单行提问（取全文前 240 字，超出部分省略号，`title` 显示完整标签）。
- **二级详情卡**：鼠标停到列表某一行，列表右侧展开详情卡，显示「用户」该轮完整提问与「助手」完整回答——文本直接取自正文 DOM（`innerText`），不限行数不截断，超长时卡片内滚动；随指针换行切换，并自动夹在可见对话区内。未加载的更早轮次先显示 DSH 的预览摘要，加载后变全文。
- **点击跳转**：点列表任意一行，面板立即收起并滚到那一轮的用户消息；当前轮次高亮同步到刻度、列表和 DSH 自己的轮次状态，跳转目标会闪一下描边。
- **滚动联动**：滚动正文时高亮自动跟随当前阅读位置（优先读 DSH 轨道上的 `aria-current`，没有轨道时用可见性 scroll-spy 兜底）。
- **更早历史**：完整轮次来自 `turnOutline` 投影，未加载的早期轮次也在列表里（颜色略淡）；点击后由 DSH 自带的轮次导航驱动分页加载并跳转，加载期间对应刻度闪烁；若没有轮次导航可点，则回退为自动点击「加载更早」按钮分页。
- **主题自适应 / 美化插件兼容**：颜色全部取 DSH 设计令牌（`--dsw-alias-*`），且直接从会话容器上读取实际生效值——`dsh-eva-skins` 等美化插件把令牌覆盖在容器上时面板也会跟随；深浅玻璃按背景亮度自动判定，主题变化通过 MutationObserver（html/body 属性、head 样式注入）即时跟随；主题定义了 `--dsw-alias-tooltip-bg` 时面板底色直接采用同款气泡表面；列表与详情卡使用 WorkDaddy 同款雾面玻璃（`backdrop-filter: blur(16px) saturate(1.24)` + 84%/82% 面板底 + 外投影 + 顶部内发光，暗色切换为深投影与微弱内发光）；启用期间用 CSS 隐藏 DSH 自带的轮次轨道（仅 `visibility:hidden`，仍保留其导航能力）。

## 截图

> 展示图里的对话内容已统一打码（文字做了模糊处理），只保留界面结构与刻度/面板样式。

| 亮色 · 悬浮展开 + 二级详情卡 | 暗色 · 悬浮展开 + 二级详情卡 |
| --- | --- |
| ![亮色：悬浮展开列表与二级详情卡](docs/showcase/light_detail.png) | ![暗色：悬浮展开列表与二级详情卡](docs/showcase/dark_detail.png) |

| 亮色 · 收起态刻度列 | 暗色 · 收起态刻度列 |
| --- | --- |
| ![亮色：贴边透明刻度列](docs/showcase/light_collapsed.png) | ![暗色：贴边透明刻度列](docs/showcase/dark_collapsed.png) |

## 安装

前置：DSH `0.4.0-rc.1` 及以上（Web 与 Desktop 均可，已在 0.4.0-rc.1 上实测）。

### 从 GitHub 安装

```sh
# 普通 DSH / web profile
dsh plugin --profile web add github:kirito787-neet/dsh-message-nav

# DSH Desktop：在 Desktop 自带终端里（裸 dsh 默认作用于当前 profile）
dsh plugin --profile desktop add github:kirito787-neet/dsh-message-nav
```

也可以从本地源码目录安装：

```sh
git clone https://github.com/kirito787-neet/dsh-message-nav.git
dsh plugin --profile web add ./dsh-message-nav
```

**安装后重启 DSH Desktop（或对应 profile 进程）**，新的 bundle 与客户端模块才会进入加载。

### 手动安装进 desktop profile（外部 CLI 拒绝操作 desktop 时）

`~/.dsh/profiles/desktop` 由桌面应用独占，外部 `dsh plugin --profile desktop ...` 会提示 `profile "desktop" is managed exclusively by the Electron application`。可以：

1. 在 `~/.dsh/profiles/desktop/package.json` 的 `dependencies` 加入

   ```json
   "dsh-message-nav": "link:H:/Github/dsh-message-nav"
   ```

   并把 `"dsh-message-nav"` 加到 `dsh.profile.bundles` 末尾。

2. 在 `~/.dsh/profiles/desktop/node_modules/` 下建立 `dsh-message-nav` → 插件目录的符号链接（或 junction）。
3. 重启 DSH Desktop。

### 验证

```sh
node scripts/verify.mjs        # 离线自检：清单、bundle 加载、slot 注册、轮次合并
dsh --profile web --dump-config | grep -n "dsh-message-nav\|message-nav"
```

`--dump-config` 能看到 `# == dsh-message-nav` 层和 `id: message-nav` 行即说明组合层已挂上；重启 DSH 后任意打开一个有历史消息的会话，对话左侧就会出现刻度列。

## 配置

插件没有必填配置。不想用了可以在 profile 的 `cordis.patch.yml` 里关掉这一行：

```yaml
- id: message-nav
  name: dsh-message-nav
  disabled: true
```

插件不再提供界面开关（早期版本的标题栏隐藏按钮已移除）；不想看到预览时直接在 profile 的补丁层禁用本插件即可。

## 工作原理

- **Host 半（`index.js`）**：仅导出 `name` / `apply` 的空 Cordis 插件，让 Loader 挂载本包，从而触发 `dsh-client-modules` 扫描 `package.json` 的 `dsh.client.platform: "web"` 并把 `client.js` 发给浏览器。
- **Client 半（`client.js`）**：`window.__ModuleLoader__.load` 形式的浏览器 bundle，零第三方依赖（只 `require("react")` / `require("react-dom")`）。
  - `apply(ctx)` 通过 `ctx.slots.inject("conversation.session.header.utilities", …)` 注册一个 session 作用域的轻量组件（`id: dsh-message-nav`，会话标题栏的显示/隐藏按钮）。
  - 组件使用该 slot 的标准 props：`useChat(s => s.navigation.items())`（已加载窗口的轮次、prompt/response 预览与锚点 key）和 `useProjection("turnOutline")`（整段会话的轮次大纲），按轮次合并成全量列表。
  - 覆盖层用 `ReactDOM.createPortal` 挂到 `document.body`，`fixed` 定位在可见对话区（`[data-conversation-scroll]` 的滚动容器）左侧 + 8px；刻度列/列表/详情卡坐标都由实时 `getBoundingClientRect()` 计算，窗口缩放或切换会话时自动重算。
  - 点击跳转优先直接点 DSH 自带轮次轨道里对应刻度的按钮（轨道被隐藏但保留在 React 树里），由 DSH 自己的 `navigateToTurn` 负责加载历史与虚拟列表重排；找不到轨道时回退为按 `anchorKey` / `data-chat-turn` 定位并手动滚动 + 点「加载更早」。
- 不修改 DSH 源码，不引入新的 host 服务，不写后端数据；卸载插件即移除按钮与面板。

## 开发与验证

```sh
node scripts/verify.mjs
```

自检覆盖：

- `package.json` 同时声明 `dsh.bundle.patch`、`dsh.client.platform: "web"` 与 `exports["./client"]`；
- `client.js` 能在 `window.__ModuleLoader__` 下加载并具名导出 `apply` / `inject`；
- `apply(ctx)` 向 `conversation.session.header.utilities` 注入并注册 `id: dsh-message-nav`；
- `mergeTurnItems` 正确合并「已加载轮次」与「全量 turnOutline」（已加载优先补齐锚点，大纲补齐缺失预览，非法条目丢弃）；
- Host 半只用具名导出（无 `export default`）。

## 兼容性与已知限制

- 依赖 DSH `0.4.0-rc.1` 的客户端 slot（`conversation.session.header.utilities`）与 Chat 快照（`navigation.items()` / `turnOutline` 投影）以及自带的轮次轨道（`button[data-index]` + `aria-current`）；DSH 仍是 developer preview，后续版本若变更这些契约需要跟着调整。
- 隐藏自带轨道用的是结构选择器 `nav:has(> div > div > button[data-index])`；若未来 DSH 改了轨道层级，轨道会自己露出来，插件其余部分仍可用（跳转会走手动滚动兜底）。
- 只列出**用户提问**（每轮一条）与对应的回答摘要，不渲染 markdown（纯文本）；不替代 DSH 自带的轮次导航功能，而是按 WorkDaddy 的交互形态替换其呈现。

## 许可与致谢（参考上游）

本项目以 **MIT License** 发布，详见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。

编写时参考了下列上游 / 社区项目与文档（仅借鉴行为设计、官方 API 契约与写作格式，**未复制其运行时代码**）：

- **[M87shaonv/workdaddy-M87](https://github.com/M87shaonv/workdaddy-M87)**（GNU AGPL-3.0-or-later，Copyright (C) 2024-2026 WorkDaddy Contributors）——按需求拉取其源码作为参考。本插件的「左侧消息导航 / 上下文预览」交互模型（贴边透明刻度列、悬浮原地向右展开且不做滑动与淡入动画、7px/12px 刻度与主题强调色、按需分页补拉更早历史、隐藏开关）参考自其 `scripts/inject.js` 与 `docs/releases/v5.2.0.18.md`，并基于 DSH 官方客户端 API 重新实现；未复用其代码。它本身是 WorkDaddy 1.2.23 的社区维护续作，保留自己的上游声明与 AGPL 许可。
- **[deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)**（MIT，Copyright (c) DeepSeek）——DSH 官方仓库；客户端模块（`dsh.client` / `exports["./client"]`）、Web Client slots（`ctx.slots.inject` / `ctx.slots.register`）、`conversation.session.header.utilities` 插槽以及 Chat 快照的 `navigation.items()` / `turnOutline` 均以其 `packages/client/*` 与 `docs/subsystems/slots.zh.md`、`client-modules.zh.md`、`ui-chat` 文档为准。
- **[anywhere-labs/dsh-desktop](https://github.com/anywhere-labs/dsh-desktop)**（MIT）——桌面端 profile / 插件安装与重启说明（`docs/user-guide.md`、`docs/plugin-development.md`）。
- 社区教程：[deepseek-plugin.org《写一个自己的插件》](https://deepseek-plugin.org/zh/learn/write-a-plugin)、[SmileTao/dsh-plugin-dev-skill](https://github.com/SmileTao/dsh-plugin-dev-skill)、[dshpluginhub.ai](https://dshpluginhub.ai/) 仅作打包与社区惯例参考。
