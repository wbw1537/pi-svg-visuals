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
 * Compact, cache-stable `<svg_visuals>` prompt section (<2800 characters per theme).
 * Open-ended visual reasoning, calm craft, and the existing host rendering contract.
 */
export function buildSvgVisualsPrompt(theme: SvgTheme): string {
  return `This GUI renders \`\`\`svg blocks inline beside prose. You decide freely when, how many, and in what form; never confine yourself to a fixed menu or template. Generate inline directly; no extra tool or skill call is needed.

**Visual Reasoning**
- Draw when seeing a relationship clarifies it. Let geometry carry meaning: spacing can show fit, length/area magnitude, paths direction, layers structure, and contrasting states change. These are cues, not presets.
- **Depict the mechanism or difference**: invent the shape or arrangement that explains the idea. Draw objects, gaps, forces or trajectories when helpful; use boxes for abstract entities.
- Before drawing, identify the focal insight, compose around it and reserve label space. Route connectors clear of text. Keep data and relationships accurate; mark schematic geometry when scale might mislead.

**Craft & Anti-Patterns**
- **One figure, one claim**: use as many focused visuals as useful, beside the relevant prose. Skip redundant headings and repeated facts.
- **Airy & borderless**: shared baselines, even gaps, whitespace and \`1px\` hairlines. Avoid nested boxes, pill clutter, heavy strokes, shadows, filters, gradients and prose walls.
- Label marks, curves or leader lines directly; values on marks OR a light axis. Use \`13–16px\` labels, \`20–24px\` focal values, \`11.5–12.5px\` captions (never \`<11px\`).
- ${buildPaletteLine(theme)}

**Rendering Contract**
- Fence: \`\`\`svg ... \`\`\`; standalone closing \`\`\` immediately after \`</svg>\` (never \`---\` right after \`</svg>\`).
- Canvas: \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 H" width="780" height="H">\` (no outer frame; \`H <= 560\`, usually \`160–340\`). Keep width \`780\`; center narrow drawings, crop to content.
- Root \`<g font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Segoe UI', sans-serif">\`.
- Geometry & XML: \`<text>\` never wraps (CJK ≈ \`fontSize*1.05\`, ASCII ≈ \`fontSize*0.58\`); keep inside \`[12,768]×[8,H-8]\`, check anchors, overlap and callout clearance; crop \`H = lowest_bottom + 14\`. Use \`fill="none"\` on unfilled paths/connectors; reuse a marker if needed. Escape \`&\`/\`<\`/\`>\`; no scripts, event handlers, external URLs/fonts, emoji or XML comments.`;
}
