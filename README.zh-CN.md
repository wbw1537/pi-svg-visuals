# pi-svg-visuals

[English](README.md) · **简体中文**

**为 Pi GUI / Web-UI 用户打造的克制、ChatGPT 风格内联静态 SVG 视觉扩展。**

`pi-svg-visuals` 是一个轻量、零运行时依赖的 [Pi 社区包](https://pi.dev/packages)，为各类可视化 Pi 前端带来清爽、原生感十足的内联 `` ```svg `` 图示与解释卡片——支持 [`@agegr/pi-web`](https://github.com/agegr/pi-web)、[`jmfederico/pi-web`](https://github.com/jmfederico/pi-web)、[`pi-gui`](https://github.com/minghinmatthewlam/pi-gui)、[`piclaw`](https://github.com/rcarmo/piclaw) 和 [`pi-webapp`](https://github.com/chengzhiyi/pi-webapp)——同时在纯终端 CLI `pi` 及无头/子代理（subagent）会话中保持**完全静默（0 token 注入）**。

## Token 开销与模型说明

> **说明**：以下 Token 统计数据与页面中的全部效果截图均基于 **Gemini 4 Neon**（`thinking: high`）实测得到。实际 SVG 绘图质量、空间几何准确度与思考开销高度取决于所选用底层模型的能力。

| 场景 | Token 增量 | 说明 |
| :--- | :---: | :--- |
| **终端 CLI `pi` / 所有 Subagent** | **`0` tokens** | 默认 `auto` 自动静默；注册工具数为 `0`，内置 `SKILL.md` 关闭模型自动注入 |
| **GUI / Web-UI 静态提示词** | **`+803` input tokens** | `light` 主题（2,733 字符；`dark`/`neutral` 约 ~780 tokens）；注入固定系统段落，多轮对话直接命中 Prompt Cache |
| **画图时的可见 SVG 源码（每张图）** | **`~+1,590` output tokens** | 单图约 5,250 字符（1–2 图回答平均约 ~2,190 tokens）；不画图时输出增量为 `0` |
| **思考开销（`thinking: high`）** | **`~+5k–19k` output tokens** | 8 题零样本评测中，开启画图后总输出平均增加 `+12,850` tokens（其中约 83% 用于推演坐标与排版）；调低 thinking 档位会显著下降 |

## 真实效果展示

以下所有案例均由 **Gemini 4 Neon** 在 `@agegr/pi-web` 中配合 `pi-svg-visuals` v0.1.1 **零样本自然生成**，提问时未要求模型绘制任何 SVG：

### 光学成像几何与长焦压缩感

*为什么 35 mm 与 135 mm 镜头在保持人物画面大小一致时，背景大小迥异——1:1 视场锥光路、3:2 实拍构图对比与背景缩放系数曲线 `k = d / (d + Δd)`。*

![光学几何示例：35mm 与 135mm 镜头视场锥及背景缩放曲线](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/example-optics-geometry.png)

### 空间几何与贴合间隙

*对比 102 mm 与 108 mm 雪鞋内部前掌横向余量——自定义横截面轮廓 + 1:1 间隙尺寸标注。*

![空间几何示例：雪鞋前掌横向空间对比](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/example-spatial-fit.png)

### 电路原理与数学曲线

*5 V 直流电源经 10 kΩ 电阻向 100 μF 电容充电——电路原理图、驱动压差柱状图、指数充电曲线与 `1τ` 切线和公式正文自然融合。*

![电子电路与数学曲线示例：RC 电容充电与时间常数 τ](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/example-rc-circuit.png)

### 抽象概念可视化

*直观呈现复式记账中「信用卡消费 100 元 + 银行还款 100 元」为何只计入一次费用，以及资产、负债、费用三项的净变动。*

![抽象概念示例：复式记账信用卡消费与还款](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/example-accounting-flow.png)

## 为什么选择内联静态 SVG？

- **永久展开在正文流中**：不同于扩展工具卡片（在 `pi-web` 等宿主中，对话结束后会自动折叠进工具行），`` ```svg `` 代码块会**始终直接展开**在回答正文旁。
- **开放式视觉推理，不限制图型**：鼓励模型用几何关系承载语义，按问题本身自由发明最合适的图形形态，围绕核心洞察规划构图，不套固定模板；搭配灰阶优先的克制审美，让每张图轻盈易读。
- **仅 GUI 自动生效（终端 / 子代理 0 token）**：默认 `auto` 模式——在 `@agegr/pi-web`、RPC 类 Pi GUI（`ctx.mode === "rpc"`）及非 TTY 嵌入式 UI 宿主中自动启用；在普通终端 CLI TUI（`pi`）及无头/子代理会话（`!ctx.hasUI`）中**注入 0 token**。
- **紧凑且对 Prompt Cache 友好**：每个主题控制在 2,800 字符以内，通过 Pi 结构化的 `before_agent_start` `systemPromptOptions.sections["svg_visuals"]` API 注入（在 `@mariozechner/pi-coding-agent` 上自动降级为 `systemPrompt` 追加）。绘图前无需额外调用 `read SKILL.md`。
- **静默 XML 安全网**：基于词法扫描的 `message_end` 自动修复会静默补全 `</svg>` 后遗漏的闭合 `` ``` `` 围栏、缺失的 `xmlns` 与未转义的裸 `&`，同时完好保留 CDATA、注释和引号内的 `>` 属性。
- **零运行时依赖**：纯 TypeScript 由 Pi（`jiti`）原生加载，同时兼容 `@earendil-works/pi-coding-agent` 与 `@mariozechner/pi-coding-agent`。

## 安装

```bash
# 通过 npm 安装
pi install npm:pi-svg-visuals

# 或直接从 GitHub 安装
pi install git:github.com/wbw1537/pi-svg-visuals
```

安装后重启 Pi 或执行 `/reload` 即可生效。

## 命令、参数与环境变量

| 命令 / 参数 / 环境变量 | 说明 |
| :--- | :--- |
| `/svg` 或 `/svg status` | 查看当前生效状态（`ON`/`OFF` 及识别到的宿主类型）、当前主题、自动修复开关及最近一条回答中的 SVG 数量 |
| `/svg auto` | **默认模式**：仅在 GUI / Web-UI 宿主自动启用；终端 CLI 与子代理注入 0 token |
| `/svg on` | 在所有环境中强制开启（例如在终端里想画图后配合 `/svg export` 导出） |
| `/svg off` | 全局关闭内联 SVG 视觉引导 |
| `/svg theme light \| dark \| neutral` | 切换注入的灰阶优先配色方案以适配你的 GUI 主题 |
| `/svg repair on \| off` | 开启或关闭 `message_end` 静默自动修复 |
| `/svg check` | 校验最近一条助手回答中的所有 `` ```svg `` 块（XML 标签配对、属性引号、`xmlns`、`viewBox`、高度上限、禁用标签） |
| `/svg export [dir]` | 将最近一条助手回答中的所有内联 `` ```svg `` 导出为独立 `.svg` 文件（默认输出到 `.pi-svg-exports/`） |
| `pi --no-svg` | 仅本次启动禁用 SVG 引导，不修改持久化配置 |
| `PI_SVG_VISUALS_GUI=1 \| 0` | 手动覆盖 GUI 宿主自动检测结果 |

偏好设置持久化保存在 `~/.pi/agent/pi-svg-visuals.json`（遵守 `PI_CODING_AGENT_DIR`），会话内临时切换会随 `/tree` 分支历史自动恢复。

## 目录结构

- `extensions/index.ts` — Pi 扩展主体（`before_agent_start` 段落注入、`message_end` 围栏与 XML 自动修复、`/svg` 命令、`--no-svg` 参数与状态提示）。
- `extensions/config.ts` — 持久化配置读写与 GUI 宿主自动检测（`detectGuiHost`）。
- `extensions/prompt.ts` — 面向 `light` / `dark` / `neutral` 主题的紧凑开放式视觉推理提示词。
- `extensions/svg-utils.ts` — 支持引号、注释与 CDATA 的 XML 词法扫描器、修复器、校验器与防覆盖导出器。
- `skills/svg-visuals/` — 可选内置参考技能（`disable-model-invocation: true`，需要时可通过 `/skill:svg-visuals` 手动调用），提供非穷举的间距与比例参考。

## 开发与测试

```bash
npm run typecheck
npm test
```

## 开源协议

MIT
