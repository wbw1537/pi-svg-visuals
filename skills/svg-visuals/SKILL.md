---
name: svg-visuals
description: Optional visual craft reference bundled with pi-svg-visuals (invoke explicitly with /skill:svg-visuals for spacing/proportion benchmarks while keeping full creative freedom over what to draw).
disable-model-invocation: true
---

# Calm Native SVG Craft (`pi-svg-visuals`)

This optional reference collects spacing and visual-restraint principles inspired by ChatGPT's calm native UI and high-signal technical diagramming. It is **not** a closed catalog of allowed diagram types—invent whatever visual form best clarifies the user's topic.

## Core Principles

1. **Full freedom of visual form**:
   - Never force a topic into a preset template or generic box-and-arrow flowchart.
   - Encode meaning through position, spacing, size, direction, layers and change. Choose the combination that fits the subject; the examples below are cues rather than presets.
   - Draw the actual thing when helpful—a physical object, cross-section, geometric angle, spatial fit, before→after state change, curve with a labelled threshold, uncluttered flow, comparison table, or anything else that lets a reader grasp the idea in 2 seconds.
2. **One figure, one claim**:
   - Keep each SVG light and focused on one point for the section it inhabits.
   - Use as many focused visuals as the explanation benefits from; place each beside the relevant prose.
   - Compose around the focal insight, reserving room for direct labels and clear connectors before drawing.
   - Let the visual carry its facts directly instead of duplicating an adjacent bullet list or Markdown heading.
3. **Grey-first, achromatic chrome**:
   - Follow the active theme palette injected in `<svg_visuals>` (`light`, `dark`, or `neutral`). For example, in the **light** theme use graphite ink (`#111827`), muted labels (`#6b7280`), open whitespace, and `1px` hairlines (`#e5e7eb` / `#f1f5f9`); in the **dark** theme use the injected light ink (`#f8fafc`), muted (`#94a3b8`), and dark hairline (`#334155`). Always stay flat by conviction—zero shadows, zero box-inside-box borders.
   - Color must earn its place: 90% monochrome + **1** accent for single-focus stats/curves/differences, or calm semantic tints from the active theme palette only when distinguishing genuinely different categories, zones, or parallel lanes.
4. **Shared baselines & direct labeling**:
   - Align to a quiet grid; label marks, curves, arrows, and leader lines directly.
   - Put values on the marks OR on a light axis—not both.
   - Keep labels comfortable to read (`13–16px` primary labels, `20–24px` hero stats, `11.5–12.5px` captions; never below `11px`).

## Anti-Patterns to Reject

- Mega-dashboards cramming KPI boxes + charts + explanation cards into one tall SVG.
- Nested boxes around every metric/label, pill-badge clutter, or multi-sentence prose inside SVGs.
- Decorative rainbow colors, heavy strokes, drop shadows, blur/glow filters, noisy gradients, emoji, external URLs/fonts, `<script>`, or `<!-- XML comments -->`.
- Text overlapping outlines/shapes, `text-anchor="end"` overflowing past `x=0`, shrinking `viewBox` width below `780` (which distorts font scale), connectors missing `fill="none"`, unclosed `` ```svg `` fences, or `---` right after `</svg>`.

## Host Rendering Contract

- Fence: `` ```svg `` closed with a standalone `` ``` `` on the **very next line** after `</svg>`.
- Canvas: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 H" width="780" height="H">` with transparent background (no outer frame rect) and `H <= 560` (center narrow drawings inside `780`).
- Root `<g>`: `font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Segoe UI', sans-serif"`.
- Width math: CJK ≈ `fontSize * 1.05`, ASCII ≈ `fontSize * 0.58`; crop tightly (`H = lowest_bottom + 14`).

For a few non-exhaustive spacing/proportion examples, see [references/visual-grammar.md](references/visual-grammar.md).
