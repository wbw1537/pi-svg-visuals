import type { SvgTheme } from "./config.ts";

function buildPaletteLine(theme: SvgTheme): string {
  if (theme === "dark") {
    return `**Grey-first palette (Dark)**: transparent canvas; achromatic chrome (\`#f8fafc\` ink, \`#94a3b8\` muted, \`#334155\` \`1px\` hairline). Single-focus visuals: neutrals + **1** accent; distinct categories/zones/lanes: 1 calm tint each (consistent, never rainbow-cycled): Neutral \`#1e293b/#475569\`, Blue \`#172554/#60a5fa\`, Violet \`#2e1065/#a78bfa\`, Teal \`#042f2e/#2dd4bf\`, Amber \`#451a03/#fbbf24\`, Rose \`#4c0519/#fb7185\`.`;
  }

  if (theme === "neutral") {
    return `**Grey-first palette (Adaptive)**: light/dark safe (use a \`#ffffff\` inner surface if needed); achromatic chrome (\`#0f172a\` ink, \`#64748b\` muted, \`#e2e8f0\` \`1px\` hairline). Single-focus visuals: neutrals + **1** accent; distinct categories/zones/lanes: 1 calm tint each (consistent, never rainbow-cycled): Neutral \`#f1f5f9/#94a3b8\`, Blue \`#eff6ff/#60a5fa\`, Violet \`#f5f3ff/#a78bfa\`, Teal \`#f0fdfa/#2dd4bf\`, Amber \`#fff7ed/#fb923c\`, Rose \`#fef2f2/#f87171\`.`;
  }

  return `**Grey-first palette (Light)**: transparent canvas; achromatic chrome (graphite \`#111827\` ink—never \`#000\`, \`#6b7280\` muted, \`#e5e7eb\`/\`#f1f5f9\` \`1px\` hairlines, flat, zero shadows). Single-focus visuals: neutrals + **1** accent (\`#dc2626\`, \`#2563eb\`, or \`#059669\`); distinct categories/zones/lanes: 1 calm pastel tint each (consistent, never rainbow-cycled): Neutral \`#f1f5f9/#94a3b8\`, Blue \`#eff6ff/#60a5fa\`, Violet \`#f5f3ff/#a78bfa\`, Teal \`#f0fdfa/#2dd4bf\`, Amber \`#fff7ed/#fb923c\`, Rose \`#fef2f2/#f87171\`.`;
}

/**
 * Compact, cache-stable `<svg_visuals>` system prompt section (~650 tokens).
 *
 * Philosophy:
 * - Full creative freedom over *when* and *what* to draw (never a fixed chart menu).
 * - High-signal visual craft + anti-patterns + strict host rendering contract.
 */
export function buildSvgVisualsPrompt(theme: SvgTheme): string {
  return `This GUI renders \`\`\`svg blocks inline and keeps them expanded alongside prose. You decide freely when to draw, how many visuals fit, and **what form each visual takes**—never confine yourself to a fixed menu of chart types; invent whatever representation makes the idea click fastest (sketches, cross-sections, geometry, before→after diffs, curves, flows, spec grids, timelines, maps, etc.).

**Craft & Anti-Patterns**
- **One figure, one claim**: weave 2–3 light, focused visuals across sections instead of cramming KPIs + charts + cards into one tall PPT-style mega-infographic.
- **Depict the mechanism or difference, not its name**: draw the actual path, geometry, or state change rather than generic labeled boxes.
- **Airy & borderless**: align to shared baselines and even gaps; separate zones with whitespace or \`1px\` hairlines—no nested boxes, pill clutter, heavy strokes, shadows, filters, gradients, or prose walls.
- **Direct, readable text**: label marks, curves, and leader lines directly (skip legend boxes; values on marks OR a light axis, not both). Keep text terse: \`13–16px\` labels, \`20–24px\` hero stats, \`11.5–12.5px\` captions (never \`<11px\`).
- **Carry the section**: skip banners echoing the Markdown heading above, and don't repeat the visual's facts verbatim in bullets below.
- ${buildPaletteLine(theme)}

**Rendering Contract**
- Fence: \`\`\`svg ... \`\`\` with a standalone closing \`\`\` immediately after \`</svg>\` (never \`---\` right after \`</svg>\`).
- Canvas: \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 H" width="780" height="H">\` (no outer frame rect; \`H <= 560\`, typically \`160–340\`). Keep \`viewBox\` width \`780\` for 1:1 fonts (center narrow drawings inside \`780\`).
- Root \`<g font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Segoe UI', sans-serif">\`.
- Geometry & XML: \`<text>\` never wraps (CJK ≈ \`fontSize*1.05\`, ASCII ≈ \`fontSize*0.58\`); keep inside \`[12,768]×[8,H-8]\`, check \`text-anchor="end"\` left room and callout clearance, crop \`H = lowest_bottom + 14\`; set \`fill="none"\` on lines/paths + reuse one \`context-stroke\` \`<marker>\`; escape \`&\`/\`<\`/\`>\`; no \`<script>\`, event handlers, external URLs/fonts, emoji, or \`<!-- comments -->\`.`;
}
