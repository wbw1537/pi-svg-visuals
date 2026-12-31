import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SVG_NS = "http://www.w3.org/2000/svg";
const OPEN_FENCE_RE = /^([ \t]{0,3})(`{3,}|~{3,})([^\n]*)$/;
const BARE_AMP_TEST_RE = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/;
const BARE_AMP_REPLACE_RE = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g;
const MAX_RECOMMENDED_HEIGHT = 560;

export interface ExtractedSvgBlock {
  index: number;
  svg: string;
  closed: boolean;
  startLine: number;
  endLine: number;
  fence: string;
}

export interface RepairResult {
  text: string;
  changed: boolean;
  fixes: string[];
}

export interface SvgValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  viewBox?: { width: number; height: number };
}

interface RawLine {
  text: string;
  eol: string;
}

interface ParsedAttr {
  name: string;
  value: string;
  valueStart: number;
  valueEnd: number;
}

type XmlToken =
  | { kind: "text"; start: number; end: number }
  | { kind: "comment"; start: number; end: number; unclosed?: boolean }
  | { kind: "cdata"; start: number; end: number; unclosed?: boolean }
  | { kind: "pi"; start: number; end: number; unclosed?: boolean }
  | { kind: "closeTag"; start: number; end: number; tagName: string }
  | {
      kind: "openTag";
      start: number;
      end: number;
      tagName: string;
      nameEnd: number;
      selfClosing: boolean;
      attrs: ParsedAttr[];
      syntaxErrors: string[];
      unclosed?: boolean;
    };

function splitLinesPreservingEol(input: string): RawLine[] {
  const result: RawLine[] = [];
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "\r") {
      if (input[i + 1] === "\n") {
        result.push({ text: input.slice(start, i), eol: "\r\n" });
        i++;
        start = i + 1;
      } else {
        result.push({ text: input.slice(start, i), eol: "\r" });
        start = i + 1;
      }
    } else if (ch === "\n") {
      result.push({ text: input.slice(start, i), eol: "\n" });
      start = i + 1;
    }
  }
  if (start < input.length || result.length === 0) {
    result.push({ text: input.slice(start), eol: "" });
  }
  return result;
}

function joinRawLines(lines: RawLine[]): string {
  return lines.map((l) => l.text + l.eol).join("");
}

function isClosingFence(line: string, fenceChar: string, minLen: number): boolean {
  const trimmed = line.replace(/^[ \t]{0,3}/, "").trimEnd();
  if (trimmed.length < minLen) return false;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] !== fenceChar) return false;
  }
  return true;
}

/**
 * Quote-, comment-, and CDATA-aware XML lexical scanner for SVG documents.
 */
function scanXmlTokens(input: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  const len = input.length;
  let i = 0;

  while (i < len) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      tokens.push({ kind: "text", start: i, end: len });
      break;
    }
    if (lt > i) {
      tokens.push({ kind: "text", start: i, end: lt });
    }

    // Comment: <!-- ... -->
    if (input.startsWith("<!--", lt)) {
      const close = input.indexOf("-->", lt + 4);
      if (close === -1) {
        tokens.push({ kind: "comment", start: lt, end: len, unclosed: true });
        break;
      }
      tokens.push({ kind: "comment", start: lt, end: close + 3 });
      i = close + 3;
      continue;
    }

    // CDATA: <![CDATA[ ... ]]>
    if (input.startsWith("<![CDATA[", lt)) {
      const close = input.indexOf("]]>", lt + 9);
      if (close === -1) {
        tokens.push({ kind: "cdata", start: lt, end: len, unclosed: true });
        break;
      }
      tokens.push({ kind: "cdata", start: lt, end: close + 3 });
      i = close + 3;
      continue;
    }

    // Processing instruction: <? ... ?>
    if (input.startsWith("<?", lt)) {
      const close = input.indexOf("?>", lt + 2);
      if (close === -1) {
        tokens.push({ kind: "pi", start: lt, end: len, unclosed: true });
        break;
      }
      tokens.push({ kind: "pi", start: lt, end: close + 2 });
      i = close + 2;
      continue;
    }

    // Declaration (e.g. <!DOCTYPE ...>)
    if (input.startsWith("<!", lt)) {
      let j = lt + 2;
      let quote: string | null = null;
      while (j < len) {
        const ch = input[j];
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          break;
        }
        j++;
      }
      if (j >= len) {
        tokens.push({ kind: "pi", start: lt, end: len, unclosed: true });
        break;
      }
      tokens.push({ kind: "pi", start: lt, end: j + 1 });
      i = j + 1;
      continue;
    }

    // Closing tag: </name>
    if (input[lt + 1] === "/") {
      const close = input.indexOf(">", lt + 2);
      if (close === -1) {
        tokens.push({ kind: "text", start: lt, end: len });
        break;
      }
      const tagName = input.slice(lt + 2, close).trim();
      tokens.push({ kind: "closeTag", start: lt, end: close + 1, tagName });
      i = close + 1;
      continue;
    }

    // Opening or self-closing tag: <name attr="val" ... /?>
    const nameMatch = input.slice(lt + 1).match(/^([a-zA-Z_][\w:.-]*)/);
    if (!nameMatch) {
      // Bare '<' in text
      tokens.push({ kind: "text", start: lt, end: lt + 1 });
      i = lt + 1;
      continue;
    }

    const tagName = nameMatch[1];
    const nameEnd = lt + 1 + tagName.length;
    let j = nameEnd;
    const attrs: ParsedAttr[] = [];
    const syntaxErrors: string[] = [];
    let selfClosing = false;
    let closedTag = false;

    while (j < len) {
      // Skip whitespace
      while (j < len && /\s/.test(input[j])) j++;
      if (j >= len) break;

      if (input[j] === ">") {
        closedTag = true;
        j++;
        break;
      }
      if (input[j] === "/" && input[j + 1] === ">") {
        selfClosing = true;
        closedTag = true;
        j += 2;
        break;
      }

      // Attribute name
      const attrNameStart = j;
      while (j < len && /[\w:.-]/.test(input[j])) j++;
      if (j === attrNameStart) {
        syntaxErrors.push(`Unexpected character '${input[j]}' in <${tagName}>`);
        j++;
        continue;
      }
      const attrName = input.slice(attrNameStart, j);

      while (j < len && /\s/.test(input[j])) j++;
      if (input[j] !== "=") {
        syntaxErrors.push(`Attribute '${attrName}' in <${tagName}> is missing '='`);
        continue;
      }
      j++; // skip '='
      while (j < len && /\s/.test(input[j])) j++;

      const quote = input[j];
      if (quote !== '"' && quote !== "'") {
        syntaxErrors.push(`Attribute '${attrName}' in <${tagName}> must be quoted`);
        while (j < len && !/[\s/>]/.test(input[j])) j++;
        continue;
      }

      j++; // skip opening quote
      const valueStart = j;
      const closeQuote = input.indexOf(quote, j);
      if (closeQuote === -1) {
        syntaxErrors.push(`Unclosed quote for attribute '${attrName}' in <${tagName}>`);
        j = len;
        break;
      }
      attrs.push({
        name: attrName,
        value: input.slice(valueStart, closeQuote),
        valueStart,
        valueEnd: closeQuote,
      });
      j = closeQuote + 1;
    }

    tokens.push({
      kind: "openTag",
      start: lt,
      end: j,
      tagName,
      nameEnd,
      selfClosing,
      attrs,
      syntaxErrors,
      unclosed: !closedTag,
    });
    i = j;
  }

  return tokens;
}

/**
 * Checks whether the given SVG fragment has seen an opening `<svg>` tag and
 * closed its root `</svg>` outside comments, CDATA, and quoted attributes.
 */
function hasClosedRootSvg(fragment: string): boolean {
  const tokens = scanXmlTokens(fragment);
  let sawOpen = false;
  let depth = 0;

  for (const tok of tokens) {
    if (tok.kind === "openTag" && tok.tagName.toLowerCase() === "svg") {
      if (tok.unclosed) return false;
      sawOpen = true;
      if (!tok.selfClosing) depth++;
      if (tok.selfClosing && depth === 0) return true;
    } else if (tok.kind === "closeTag" && tok.tagName.toLowerCase() === "svg") {
      depth--;
      if (sawOpen && depth <= 0) return true;
    }
  }
  return false;
}

/**
 * Detects a closing fence stuck on the same line after `</svg>`, e.g. `</svg>``` `,
 * without using a dynamic RegExp.
 */
function splitSameLineClosingFence(
  line: string,
  fenceChar: string,
  minLen: number,
): { beforeFence: string; fenceText: string } | null {
  const trimmedRight = line.trimEnd();
  let end = trimmedRight.length;
  while (end > 0 && trimmedRight[end - 1] === fenceChar) {
    end--;
  }
  const fenceLen = trimmedRight.length - end;
  if (fenceLen < minLen) return null;

  const beforeFence = trimmedRight.slice(0, end).trimEnd();
  if (!/<\/svg\s*>$/i.test(beforeFence)) return null;

  return {
    beforeFence,
    fenceText: trimmedRight.slice(end),
  };
}

function repairSvgBody(body: string, fixes: string[], blockIndex: number): string {
  const tokens = scanXmlTokens(body);
  const replacements: Array<{ start: number; end: number; text: string }> = [];
  let addedXmlns = false;
  let escapedAmp = false;

  for (const tok of tokens) {
    if (tok.kind === "openTag" && tok.tagName.toLowerCase() === "svg" && !addedXmlns) {
      if (!tok.unclosed) {
        const hasXmlns = tok.attrs.some((a) => a.name.toLowerCase() === "xmlns");
        if (!hasXmlns) {
          replacements.push({
            start: tok.nameEnd,
            end: tok.nameEnd,
            text: ` xmlns="${SVG_NS}"`,
          });
          addedXmlns = true;
        }
      }
      for (const attr of tok.attrs) {
        if (BARE_AMP_TEST_RE.test(attr.value)) {
          replacements.push({
            start: attr.valueStart,
            end: attr.valueEnd,
            text: attr.value.replace(BARE_AMP_REPLACE_RE, "&amp;"),
          });
          escapedAmp = true;
        }
      }
      continue;
    }

    if (tok.kind === "openTag") {
      for (const attr of tok.attrs) {
        if (BARE_AMP_TEST_RE.test(attr.value)) {
          replacements.push({
            start: attr.valueStart,
            end: attr.valueEnd,
            text: attr.value.replace(BARE_AMP_REPLACE_RE, "&amp;"),
          });
          escapedAmp = true;
        }
      }
      continue;
    }

    if (tok.kind === "text") {
      const slice = body.slice(tok.start, tok.end);
      if (BARE_AMP_TEST_RE.test(slice)) {
        replacements.push({
          start: tok.start,
          end: tok.end,
          text: slice.replace(BARE_AMP_REPLACE_RE, "&amp;"),
        });
        escapedAmp = true;
      }
    }
    // Comments and CDATA are intentionally untouched.
  }

  if (replacements.length === 0) {
    return body;
  }

  if (addedXmlns) {
    fixes.push(`block #${blockIndex}: added missing xmlns attribute`);
  }
  if (escapedAmp) {
    fixes.push(`block #${blockIndex}: escaped bare '&' entities`);
  }

  // Apply replacements from right to left so offsets remain valid.
  replacements.sort((a, b) => b.start - a.start);
  let out = body;
  for (const rep of replacements) {
    out = out.slice(0, rep.start) + rep.text + out.slice(rep.end);
  }
  return out;
}

/**
 * Deterministically repairs common LLM inline SVG Markdown glitches:
 * - Missing closing fence right after `</svg>` inside an unclosed ```svg block
 * - Closing fence stuck on the same line as `</svg>` (e.g. `</svg>``` `)
 * - Missing `xmlns="http://www.w3.org/2000/svg"` on root `<svg>`
 * - Unescaped bare `&` characters inside SVG text/attributes (never inside CDATA or comments)
 *
 * Preserves original line endings and leaves non-SVG fences, nested example fences
 * (e.g. ````markdown), and already-valid SVG blocks byte-identical.
 */
export function repairAssistantMarkdown(markdown: string): RepairResult {
  if (!/(?:`{3,}|~{3,})\s*svg(?:\s|$)/i.test(markdown)) {
    return { text: markdown, changed: false, fixes: [] };
  }

  const lines = splitLinesPreservingEol(markdown);
  const out: string[] = [];
  const fixes: string[] = [];

  let i = 0;
  let svgBlockIndex = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const openMatch = raw.text.match(OPEN_FENCE_RE);

    if (!openMatch) {
      out.push(raw.text + raw.eol);
      i++;
      continue;
    }

    const indent = openMatch[1];
    const fence = openMatch[2];
    const fenceChar = fence[0];
    const info = openMatch[3].trim();
    const isSvgFence = /^svg(?:\s|$)/i.test(info);

    if (!isSvgFence) {
      out.push(raw.text + raw.eol);
      i++;
      while (i < lines.length) {
        out.push(lines[i].text + lines[i].eol);
        if (isClosingFence(lines[i].text, fenceChar, fence.length)) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    svgBlockIndex++;
    out.push(raw.text + raw.eol);
    i++;

    const bodyLines: RawLine[] = [];
    let closedNormally = false;
    let injectedClose = false;

    while (i < lines.length) {
      const cur = lines[i];

      if (isClosingFence(cur.text, fenceChar, fence.length)) {
        const repairedBody = repairSvgBody(joinRawLines(bodyLines), fixes, svgBlockIndex);
        out.push(repairedBody);
        out.push(cur.text + cur.eol);
        i++;
        closedNormally = true;
        break;
      }

      const sameLine = splitSameLineClosingFence(cur.text, fenceChar, fence.length);
      if (sameLine) {
        const candidateBody = joinRawLines([
          ...bodyLines,
          { text: sameLine.beforeFence, eol: cur.eol || raw.eol || "\n" },
        ]);
        if (hasClosedRootSvg(candidateBody)) {
          const lineEol = cur.eol || raw.eol || "\n";
          bodyLines.push({ text: sameLine.beforeFence, eol: lineEol });
          const repairedBody = repairSvgBody(joinRawLines(bodyLines), fixes, svgBlockIndex);
          out.push(repairedBody);
          out.push(`${indent}${sameLine.fenceText}${cur.eol}`);
          fixes.push(`block #${svgBlockIndex}: split closing fence onto its own line after </svg>`);
          i++;
          closedNormally = true;
          break;
        }
      }

      bodyLines.push(cur);
      i++;

      // Check whether root </svg> has actually closed (ignoring comments, CDATA, and quoted attrs).
      if (/<\/svg\s*>/i.test(cur.text) && hasClosedRootSvg(joinRawLines(bodyLines))) {
        let peek = i;
        while (peek < lines.length && lines[peek].text.trim() === "") {
          peek++;
        }
        const nextIsClose =
          peek < lines.length && isClosingFence(lines[peek].text, fenceChar, fence.length);

        if (!nextIsClose) {
          const syntheticEol = cur.eol || raw.eol || "\n";
          const lastBody = bodyLines[bodyLines.length - 1];
          if (lastBody.eol === "") {
            bodyLines[bodyLines.length - 1] = { text: lastBody.text, eol: syntheticEol };
          }
          const repairedBody = repairSvgBody(joinRawLines(bodyLines), fixes, svgBlockIndex);
          out.push(repairedBody);
          out.push(`${indent}${fence}${i < lines.length ? syntheticEol : ""}`);
          fixes.push(`block #${svgBlockIndex}: inserted missing closing fence after </svg>`);
          injectedClose = true;
          break;
        }
      }
    }

    if (!closedNormally && !injectedClose) {
      const repairedBody = repairSvgBody(joinRawLines(bodyLines), fixes, svgBlockIndex);
      out.push(repairedBody);
    }
  }

  const repaired = out.join("");
  return {
    text: repaired,
    changed: repaired !== markdown,
    fixes,
  };
}

/**
 * Extracts all top-level ```svg / ~~~svg fenced blocks from Markdown,
 * ignoring ```svg blocks nested inside outer fences (such as ````markdown).
 */
export function extractSvgBlocks(markdown: string): ExtractedSvgBlock[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: ExtractedSvgBlock[] = [];

  let i = 0;
  let index = 0;

  while (i < lines.length) {
    const openMatch = lines[i].match(OPEN_FENCE_RE);
    if (!openMatch) {
      i++;
      continue;
    }

    const fence = openMatch[2];
    const fenceChar = fence[0];
    const info = openMatch[3].trim();
    const isSvgFence = /^svg(?:\s|$)/i.test(info);

    if (!isSvgFence) {
      i++;
      while (i < lines.length) {
        if (isClosingFence(lines[i], fenceChar, fence.length)) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    index++;
    const startLine = i + 1;
    i++;
    const bodyLines: string[] = [];
    let closed = false;

    while (i < lines.length) {
      if (isClosingFence(lines[i], fenceChar, fence.length)) {
        closed = true;
        i++;
        break;
      }
      bodyLines.push(lines[i]);
      i++;
    }

    blocks.push({
      index,
      svg: bodyLines.join("\n").trim(),
      closed,
      startLine,
      endLine: i,
      fence,
    });
  }

  return blocks;
}

export function validateSvgBlock(svg: string, closed = true): SvgValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let viewBox: { width: number; height: number } | undefined;

  if (!closed) {
    errors.push("Unclosed ```svg code fence");
  }

  const trimmed = svg.trim();
  const tokens = scanXmlTokens(trimmed);

  const rootOpen = tokens.find((t): t is Extract<XmlToken, { kind: "openTag" }> => t.kind === "openTag");
  if (!rootOpen || rootOpen.tagName.toLowerCase() !== "svg") {
    errors.push("Root element must be <svg>");
  } else {
    const xmlnsAttr = rootOpen.attrs.find((a) => a.name.toLowerCase() === "xmlns");
    if (!xmlnsAttr || xmlnsAttr.value.toLowerCase() !== SVG_NS) {
      warnings.push('Missing xmlns="http://www.w3.org/2000/svg" on <svg>');
    }

    const vbAttr = rootOpen.attrs.find((a) => a.name.toLowerCase() === "viewbox");
    if (vbAttr) {
      const vbMatch = vbAttr.value.trim().match(/^([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)$/);
      if (vbMatch) {
        const width = Number.parseFloat(vbMatch[3]);
        const height = Number.parseFloat(vbMatch[4]);
        if (Number.isFinite(width) && Number.isFinite(height)) {
          viewBox = { width, height };
          if (height > MAX_RECOMMENDED_HEIGHT) {
            warnings.push(
              `viewBox height ${height} exceeds ${MAX_RECOMMENDED_HEIGHT}px (hosts like pi-web may downscale text)`,
            );
          }
        }
      } else {
        warnings.push(`Malformed viewBox attribute "${vbAttr.value}"`);
      }
    } else {
      warnings.push('Missing viewBox attribute (recommended: viewBox="0 0 780 H")');
    }
  }

  let hasBareAmp = false;
  let hasBareLt = false;
  let hasScript = false;
  let hasInlineHandler = false;
  let hasExternalHref = false;
  const stack: string[] = [];
  let tagMismatchReported = false;

  for (const tok of tokens) {
    if (tok.kind === "comment" && tok.unclosed) {
      errors.push("Unclosed XML comment <!--");
      continue;
    }
    if (tok.kind === "cdata" && tok.unclosed) {
      errors.push("Unclosed CDATA section <![CDATA[");
      continue;
    }
    if (tok.kind === "pi" && tok.unclosed) {
      errors.push("Unclosed XML declaration/processing instruction");
      continue;
    }

    if (tok.kind === "text") {
      const slice = trimmed.slice(tok.start, tok.end);
      if (BARE_AMP_TEST_RE.test(slice)) {
        hasBareAmp = true;
      }
      if (slice.includes("<")) {
        hasBareLt = true;
      }
      continue;
    }

    if (tok.kind === "openTag") {
      if (tok.unclosed) {
        errors.push(`Unclosed tag <${tok.tagName}>`);
      }
      for (const syntaxErr of tok.syntaxErrors) {
        errors.push(syntaxErr);
      }
      if (tok.tagName.toLowerCase() === "script") {
        hasScript = true;
      }
      for (const attr of tok.attrs) {
        const lowerName = attr.name.toLowerCase();
        if (/^on[a-z]+$/.test(lowerName)) {
          hasInlineHandler = true;
        }
        if ((lowerName === "href" || lowerName === "xlink:href") && /^https?:\/\//i.test(attr.value.trim())) {
          hasExternalHref = true;
        }
        if (BARE_AMP_TEST_RE.test(attr.value)) {
          hasBareAmp = true;
        }
      }
      if (!tok.selfClosing && !tok.unclosed) {
        stack.push(tok.tagName);
      }
      continue;
    }

    if (tok.kind === "closeTag" && !tagMismatchReported) {
      const top = stack.pop();
      if (top !== tok.tagName) {
        errors.push(`Mismatched XML closing tag </${tok.tagName}>${top ? ` (expected </${top}>)` : ""}`);
        tagMismatchReported = true;
      }
    }
  }

  if (hasScript) {
    errors.push("Contains disallowed <script> element (blocked in <img> SVG hosts)");
  }
  if (hasInlineHandler) {
    errors.push("Contains inline event handler attribute (on*=)");
  }
  if (hasExternalHref) {
    warnings.push("Contains external HTTP(S) href (blocked in sandboxed <img> SVG hosts)");
  }
  if (hasBareAmp) {
    errors.push("Contains unescaped bare '&' character (use &amp;)");
  }
  if (hasBareLt) {
    errors.push("Contains unescaped bare '<' character in text (use &lt;)");
  }
  if (stack.length > 0 && !tagMismatchReported) {
    errors.push(`Unclosed XML tag(s): ${stack.map((t) => `<${t}>`).join(", ")}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    viewBox,
  };
}

function writeUniqueSvgFile(targetDir: string, baseName: string, content: string): string {
  for (let attempt = 1; attempt <= 1000; attempt++) {
    const suffix = attempt === 1 ? "" : `-${attempt}`;
    const filePath = join(targetDir, `${baseName}${suffix}.svg`);
    try {
      writeFileSync(filePath, content, { encoding: "utf8", flag: "wx" });
      return filePath;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST") continue;
      throw err;
    }
  }
  throw new Error(`Could not allocate unique SVG filename for ${baseName}`);
}

export function exportSvgBlocks(
  blocks: ExtractedSvgBlock[],
  targetDir: string,
  prefix = "visual",
): string[] {
  mkdirSync(targetDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 23);
  const saved: string[] = [];

  for (const block of blocks) {
    const idx = String(block.index).padStart(2, "0");
    const baseName = `${prefix}-${stamp}-${idx}`;
    const normalized = block.svg.endsWith("\n") ? block.svg : `${block.svg}\n`;
    saved.push(writeUniqueSvgFile(targetDir, baseName, normalized));
  }

  return saved;
}
