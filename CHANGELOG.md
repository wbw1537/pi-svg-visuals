# Changelog

## [0.1.1] - 2026-12-31

- Shift the compact SVG prompt toward open-ended visual reasoning: encode meaning in geometry, plan composition, and let the explanation determine visual count and placement. Preserve theme palettes, the host rendering contract, and zero extra tool or skill calls.
- Keep the per-theme prompt length budget and align the optional craft reference and tests with the revised guidance.

## [0.1.0] - 2026-12-30

- Initial release of `pi-svg-visuals` for Pi GUI & Web-UI users.
- GUI-only auto-detection (`activation: "auto"`) that activates automatically in `@agegr/pi-web`, RPC-based Pi GUIs, and non-TTY embedded UI hosts while injecting 0 tokens in terminal CLI TUI and headless/subagent runs (overridable via `/svg on`, `/svg off`, `--no-svg`, or `PI_SVG_VISUALS_GUI=1|0`).
- Compact (~680-token), cache-friendly `<svg_visuals>` prompt injected via `before_agent_start` (`systemPromptOptions.sections` with automatic `systemPrompt` fallback for `@mariozechner/pi-coding-agent`).
- Open-ended, calm grey-first visual craft philosophy—no closed menu of chart types, emphasizing *one figure, one claim*, mechanisms/geometry over generic boxes, open whitespace, `1px` hairlines, and 1:1 `780px` `viewBox` calibration.
- `/svg` slash command (`status`, `auto`, `on`, `off`, `theme light|dark|neutral`, `repair on|off`, `check`, `export [dir]`).
- Quote-, comment-, and CDATA-aware lexical XML auto-repair in `message_end` and collision-safe `.svg` exporter.
- Optional bundled `svg-visuals` skill with non-exhaustive spacing & proportion benchmarks.
