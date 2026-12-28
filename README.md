# dsh-message-nav

**DeepSeek Harness（DSH）插件：在当前会话左手边显示「上下文预览」**——把这一场对话里你发过的每条提问列成贴边刻度列，鼠标悬浮原地展开完整列表，点击任意一条平滑跳转到对应轮次；更早的历史没加载时会显示「正在加载更早消息…」并自动翻页补拉。

![version](https://img.shields.io/badge/version-0.1.0-2f6feb) ![license](https://img.shields.io/badge/license-MIT-3fb950) ![platform](https://img.shields.io/badge/platform-DSH%20Web%20%7C%20DSH%20Desktop-lightgrey)

> **非官方开源插件**：dsh-message-nav 是 DeepSeek Harness 的社区扩展，与 DeepSeek 官方及其团队无隶属关系，也未经其背书或赞助。插件只在浏览器端读取当前会话界面已渲染的轮次数据，不修改 DSH 本体、不上传任何内容；"DeepSeek Harness"、"DSH" 等名称与资源归其权利人所有。请自行评估使用风险并遵守相关服务条款。

功能参考自 **WorkDaddy-M87** 的「消息导航 / 会话消息索引」（左侧提问定位条），针对 DSH 用官方客户端插件 API 重写实现。

## 它长什么样

- **收起态**：紧贴对话正文列左侧沟槽的一条透明刻度列，每一轮提问一个小圆点；当前阅读到的轮次圆点更大并跟随主题强调色。
- **悬浮展开**：鼠标移到刻度列上，原地向右展开面板（**不做滑动/淡入动画**，移开立即收起），列出本轮会话所有用户提问（单行省略，悬停看全文）。
- **点击跳转**：点任意一条，平滑滚动到那一轮的用户消息并高亮当前项。
- **滚动联动**：滚动对话正文时，刻度与列表的高亮自动跟着当前阅读位置走。
- **按需补拉更早历史**：未加载的早期轮次也列在面板里（右侧带小圆点），点击后显示「正在加载更早消息…」，自动驱动 DSH 内置的「加载更早」分页，加载到位后跳转。
- **固定 / 隐藏**：面板右上角「固定」按钮可常驻展开；会话标题栏右侧有一个列表图标按钮，随时隐藏/显示整条预览（状态记在 `localStorage` 的 `dsh-message-nav:v1`）。
- **主题自适应**：颜色全部取 DSH 设计令牌（`--dsw-alias-*`），亮色/暗色主题下自动适配。

## 安装

前置：DSH `0.1.7-rc.2` 及以上（Web 与 Desktop 均可）。

### 从 GitHub 安装

```sh
# 普通 DSH / web profile
dsh plugin --profile web add github:kirito787-netizen/dsh-message-nav

# DSH Desktop：在 Desktop 自带终端里（裸 dsh 默认作用于当前 profile）
dsh plugin --profile desktop add github:kirito787-netizen/dsh-message-nav
```

也可以从本地源码目录安装：

```sh
git clone https://github.com/kirito787-netizen/dsh-message-nav.git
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

界面偏好保存在浏览器 `localStorage`：

| key | 值 | 说明 |
| --- | --- | --- |
| `dsh-message-nav:v1` | `{"hidden":false,"pinned":false}` | `hidden` 隐藏整条预览；`pinned` 面板常驻展开 |

## 工作原理

- **Host 半（`index.js`）**：仅导出 `name` / `apply` 的空 Cordis 插件，让 Loader 挂载本包，从而触发 `dsh-client-modules` 扫描 `package.json` 的 `dsh.client.platform: "web"` 并把 `client.js` 发给浏览器。
- **Client 半（`client.js`）**：`window.__ModuleLoader__.load` 形式的浏览器 bundle，零第三方依赖（只 `require("react")` / `require("react-dom")`）。
  - `apply(ctx)` 通过 `ctx.slots.inject("conversation.session.header.utilities", …)` 注册一个 session 作用域的轻量组件（`id: dsh-message-nav`，会话标题栏的显示/隐藏按钮）。
  - 组件使用该 slot 的标准 props：`useChat(s => s.navigation.items())`（已加载窗口的轮次、prompt/response 预览与锚点 key）和 `useProjection("turnOutline")`（整段会话的轮次大纲），按轮次合并成全量列表。
  - 面板通过 `ReactDOM.createPortal` 挂到 `document.body`，用 `fixed` 定位贴在 `[data-chat-flow]` 正文列左侧；滚动时读取 `[data-chat-turn]` 节点位置做 scroll-spy。
  - 点击跳转优先按 `anchorKey` / `data-chat-turn` 找 DOM 行，在 `[data-conversation-scroll]` 滚动容器里滚到阅读线；早期未加载轮次则循环点击内置「加载更早 / Load earlier」按钮分页，直到目标出现。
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

- 依赖 DSH `0.1.7-rc.2` 的客户端 slot（`conversation.session.header.utilities`）与 Chat 快照（`navigation.items()` / `turnOutline` 投影）；DSH 仍在 developer preview，后续版本若变更这些契约需要跟着调整。
- 跳转到未加载的早期轮次依赖 DSH 内置的「加载更早 / Load earlier」按钮（中文/英文界面已适配）；若未来改文案或移除该按钮，早期轮次的分页补拉会失效（已加载轮次仍可跳转）。
- 只列出**用户提问**（每轮一条），不展开助手回复与工具调用；不替代 DSH 自带的右侧「轮次导航」圆点条，两者可同时使用。

## 许可与致谢（参考上游）

本项目以 **MIT License** 发布，详见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。

编写时参考了下列上游 / 社区项目与文档（仅借鉴行为设计、官方 API 契约与写作格式，**未复制其运行时代码**）：

- **[M87shaonv/workdaddy-M87](https://github.com/M87shaonv/workdaddy-M87)**（GNU AGPL-3.0-or-later，Copyright (C) 2024-2026 WorkDaddy Contributors）——按需求拉取其源码作为参考。本插件的「左侧消息导航 / 上下文预览」交互模型（贴边透明刻度列、悬浮原地向右展开且不做滑动与淡入动画、7px/12px 刻度与主题强调色、按需分页补拉更早历史、隐藏开关）参考自其 `scripts/inject.js` 与 `docs/releases/v5.2.0.18.md`，并基于 DSH 官方客户端 API 重新实现；未复用其代码。它本身是 WorkDaddy 1.2.23 的社区维护续作，保留自己的上游声明与 AGPL 许可。
- **[deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)**（MIT，Copyright (c) DeepSeek）——DSH 官方仓库；客户端模块（`dsh.client` / `exports["./client"]`）、Web Client slots（`ctx.slots.inject` / `ctx.slots.register`）、`conversation.session.header.utilities` 插槽以及 Chat 快照的 `navigation.items()` / `turnOutline` 均以其 `packages/client/*` 与 `docs/subsystems/slots.zh.md`、`client-modules.zh.md`、`ui-chat` 文档为准。
- **[anywhere-labs/dsh-desktop](https://github.com/anywhere-labs/dsh-desktop)**（MIT）——桌面端 profile / 插件安装与重启说明（`docs/user-guide.md`、`docs/plugin-development.md`）。
- 社区教程：[deepseek-plugin.org《写一个自己的插件》](https://deepseek-plugin.org/zh/learn/write-a-plugin)、[SmileTao/dsh-plugin-dev-skill](https://github.com/SmileTao/dsh-plugin-dev-skill)、[dshpluginhub.ai](https://dshpluginhub.ai/) 仅作打包与社区惯例参考。
