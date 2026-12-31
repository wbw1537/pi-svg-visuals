# pi-svg-visuals

**English** · [简体中文](README.zh-CN.md)

**Calm, ChatGPT-style inline static SVG visuals for Pi GUI and Web-UI users.**

`pi-svg-visuals` is a lightweight, zero-runtime-dependency [Pi package](https://pi.dev/packages) that brings airy, native-feeling inline `` ```svg `` illustrations and diagrams to visual Pi frontends—including [`@agegr/pi-web`](https://github.com/agegr/pi-web), [`jmfederico/pi-web`](https://github.com/jmfederico/pi-web), [`pi-gui`](https://github.com/minghinmatthewlam/pi-gui), [`piclaw`](https://github.com/rcarmo/piclaw), and [`pi-webapp`](https://github.com/chengzhiyi/pi-webapp)—while staying completely silent (**0 tokens injected**) in plain terminal CLI `pi` and headless/subagent runs.

## Token Overhead & Model Note

> **Note:** Both the token benchmarks below and the showcase examples were measured using **Gemini 4 Neon** (`thinking: high`). Actual visual quality, layout accuracy, and reasoning-token usage depend heavily on the capabilities of your chosen model.

| Scenario | Token Delta | Notes |
| :--- | :---: | :--- |
| **Terminal CLI `pi` & subagents** | **`0` tokens** | Auto-disabled (`activation: "auto"`); `0` tool schemas & `disable-model-invocation: true` on the bundled skill |
| **GUI / Web-UI static prompt** | **`+803` input tokens** | `light` theme (2,733 chars; `dark`/`neutral` ~780 tokens); injected into a stable system section so multi-turn chats hit prompt cache |
| **Visible SVG output (per figure)** | **`~+1,590` output tokens** | ~5,250 chars per SVG (~2,190 tokens/reply across 1–2 figures); `0` extra output when the model does not draw |
| **Reasoning overhead (`thinking: high`)** | **`~+5k–19k` output tokens** | Across an 8-prompt zero-shot benchmark, total output rose by `+12,850` tokens on average (~83% thinking tokens for geometry/layout planning); lower thinking levels reduce this substantially |

## Examples

All examples below were generated **zero-shot** with **Gemini 4 Neon** inside `@agegr/pi-web` using `pi-svg-visuals` v0.1.1 without asking the model to draw an SVG:

### Optical Geometry & Perspective Compression

*Why 35 mm vs. 135 mm lenses make the background look dramatically different when keeping the subject the same size — 1:1 field-of-view cones, 3:2 framing previews, and the background scaling curve `k = d / (d + Δd)`.*

![Optical geometry example: 35mm vs 135mm lens perspective and background scaling](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/en/example-optics-geometry.png)

### Spatial Geometry & Fit

*Comparing lateral forefoot clearance inside 102 mm vs. 108 mm ski boots — custom cross-section silhouettes with 1:1 gap callouts.*

![Spatial geometry example: ski boot forefoot lateral clearance](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/en/example-spatial-fit.png)

### Circuit Schematic & Mathematical Curve

*5 V RC charging circuit (`10 kΩ`, `100 μF`) — schematic + stacked voltage-drop bars + exponential charging curve with the `1τ` tangent woven inline with math and prose.*

![RC circuit schematic and exponential charging curve example](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/en/example-rc-circuit.png)

### Abstract Concept Visualization

*Why double-entry bookkeeping records only one expense across a credit card purchase and its later bank repayment.*

![Double-entry bookkeeping credit card flow example](https://raw.githubusercontent.com/wbw1537/pi-svg-visuals/main/assets/en/example-accounting-flow.png)

## Why Static Inline SVG?

- **Permanently expanded inline**: Unlike extension tool cards (which hosts like `pi-web` collapse behind tool rows once a turn finishes), `` ```svg `` blocks stay **always visible** right beside your prose.
- **Open-ended visual reasoning**: Encourages the model to encode meaning in geometry, choose its own visual form, and plan the layout around the focal insight. Visual count and placement follow the explanation—no fixed templates. Calm grey-first craft keeps each figure focused and readable.
- **GUI-only auto-detection (`0` CLI/subagent tokens)**: Defaults to `auto` mode—automatically activates in `@agegr/pi-web`, RPC-based Pi GUIs (`ctx.mode === "rpc"`), and non-TTY embedded UI hosts, while injecting **0 tokens** in terminal CLI TUI (`pi`) and headless/subagent sessions (`!ctx.hasUI`).
- **Compact & prompt-cache friendly**: Under 2,800 characters per theme, injected via Pi's structured `before_agent_start` `systemPromptOptions.sections["svg_visuals"]` API (with automatic fallback to `systemPrompt` for `@mariozechner/pi-coding-agent` hosts). No extra `read SKILL.md` tool call before drawing.
- **Silent safety net**: Lexical XML-aware `message_end` auto-repair quietly fixes dropped closing `` ``` `` fences after `</svg>`, missing `xmlns`, and unescaped bare `&` without touching valid SVGs (including CDATA, comments, and quoted `>` attributes).
- **Zero runtime dependencies**: Pure TypeScript loaded natively by Pi (`jiti`). Works on both `@earendil-works/pi-coding-agent` and `@mariozechner/pi-coding-agent`.

## Install

```bash
# From npm
pi install npm:pi-svg-visuals

# Or directly from GitHub
pi install git:github.com/wbw1537/pi-svg-visuals
```

Restart Pi or run `/reload`.

## Commands, Flags & Environment

| Command / Flag / Env | What it does |
| :--- | :--- |
| `/svg` or `/svg status` | Show effective status (`ON`/`OFF` + detected host), active theme, auto-repair state, and SVG count in the latest reply |
| `/svg auto` | **Default**: activate automatically only on GUI/Web-UI hosts; inject 0 tokens in terminal CLI & subagents |
| `/svg on` | Force enable in all hosts (including terminal CLI, e.g., when exporting SVGs via `/svg export`) |
| `/svg off` | Disable inline SVG visual guidance everywhere |
| `/svg theme light \| dark \| neutral` | Switch injected grey-first color palette to match your GUI theme |
| `/svg repair on \| off` | Toggle silent `message_end` auto-repair |
| `/svg check` | Validate every `` ```svg `` block in the latest assistant reply (XML balance, quoted attrs, `xmlns`, `viewBox`, height cap, disallowed tags) |
| `/svg export [dir]` | Export inline `` ```svg `` blocks from the latest assistant reply as standalone `.svg` files (default: `.pi-svg-exports/`) |
| `pi --no-svg` | Disable SVG guidance for a single invocation without modifying saved config |
| `PI_SVG_VISUALS_GUI=1 \| 0` | Explicitly override GUI host auto-detection |

Preferences persist across restarts in `~/.pi/agent/pi-svg-visuals.json` (respecting `PI_CODING_AGENT_DIR`), and per-session overrides follow `/tree` branch history.

## What's Inside

- `extensions/index.ts` — Pi extension (`before_agent_start` section injection, `message_end` SVG fence/XML auto-repair, `/svg` command, `--no-svg` flag, status pill).
- `extensions/config.ts` — Persistent config + GUI host auto-detection (`detectGuiHost`).
- `extensions/prompt.ts` — Compact open-ended visual reasoning & craft prompt for `light`, `dark`, and `neutral` themes.
- `extensions/svg-utils.ts` — Quote-, comment-, and CDATA-aware XML lexical scanner, repairer, validator, and collision-safe exporter.
- `skills/svg-visuals/` — Optional bundled skill (`disable-model-invocation: true`, available via `/skill:svg-visuals`) with non-exhaustive spacing & proportion benchmarks.

## Development & Tests

```bash
npm run typecheck
npm test
```

## License

MIT
