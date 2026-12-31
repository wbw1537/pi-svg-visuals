import { resolve } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  DEFAULT_CONFIG,
  detectGuiHost,
  isSvgActivation,
  isSvgTheme,
  loadConfig,
  resolveAgentDir,
  saveConfig,
  VALID_THEMES,
  type GuiHostDetection,
  type SvgActivation,
  type SvgTheme,
  type SvgVisualsConfig,
} from "./config.ts";
import { buildSvgVisualsPrompt } from "./prompt.ts";
import {
  exportSvgBlocks,
  extractSvgBlocks,
  repairAssistantMarkdown,
  validateSvgBlock,
} from "./svg-utils.ts";

const STATE_ENTRY_TYPE = "pi-svg-visuals:state";
const STATUS_KEY = "svg-visuals";
const PROMPT_SECTION_KEY = "svg_visuals";
const DEFAULT_EXPORT_DIR = ".pi-svg-exports";

interface SessionStateEntry {
  activation?: SvgActivation;
  /** Legacy v0.1.0 field preserved for restoring older session branches. */
  enabled?: boolean;
  theme?: SvgTheme;
  autoRepair?: boolean;
}

interface TextBlockLike {
  type: string;
  text?: string;
  [key: string]: unknown;
}

interface BeforeAgentStartCompatEvent {
  systemPrompt?: string;
  systemPromptOptions?: {
    sections?: Record<string, string>;
  };
}

function getLatestAssistantMarkdown(ctx: ExtensionContext): string | null {
  const entries = ctx.sessionManager.getBranch();
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i] as {
      type?: string;
      message?: { role?: string; content?: unknown };
    };
    if (entry.type !== "message" || entry.message?.role !== "assistant") continue;

    const content = entry.message.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      const texts = content
        .filter(
          (part): part is TextBlockLike =>
            typeof part === "object" &&
            part !== null &&
            (part as TextBlockLike).type === "text" &&
            typeof (part as TextBlockLike).text === "string",
        )
        .map((part) => part.text as string);
      if (texts.length > 0) return texts.join("\n");
    }
  }
  return null;
}

export default function piSvgVisuals(pi: ExtensionAPI): void {
  const agentDir = resolveAgentDir();
  let state: SvgVisualsConfig = { ...DEFAULT_CONFIG };
  let cliNoSvgOverride = false;
  let hostDetection: GuiHostDetection = { isGui: false, reason: "uninitialized" };

  pi.registerFlag("no-svg", {
    description: "Disable inline SVG visual guidance from pi-svg-visuals for this invocation",
    type: "boolean",
    default: false,
  });

  function isEffectivelyEnabled(ctx?: ExtensionContext): boolean {
    if (cliNoSvgOverride || state.activation === "off") return false;
    if (state.activation === "always") return true;
    const detected = ctx ? detectGuiHost(ctx) : hostDetection;
    return detected.isGui;
  }

  function updateStatus(ctx: ExtensionContext): void {
    if (!ctx.hasUI) return;
    hostDetection = detectGuiHost(ctx);
    if (!state.showStatus) {
      ctx.ui.setStatus(STATUS_KEY, undefined);
      return;
    }
    if (cliNoSvgOverride) {
      ctx.ui.setStatus(STATUS_KEY, "SVG: off (--no-svg)");
      return;
    }
    if (state.activation === "off") {
      ctx.ui.setStatus(STATUS_KEY, "SVG: off");
      return;
    }
    if (state.activation === "auto" && !hostDetection.isGui) {
      // Stay quiet in terminal TUI so CLI sessions have zero visual clutter
      ctx.ui.setStatus(STATUS_KEY, undefined);
      return;
    }
    ctx.ui.setStatus(STATUS_KEY, `SVG: ${state.theme}`);
  }

  function restoreSessionState(ctx: ExtensionContext): void {
    state = loadConfig(agentDir);
    hostDetection = detectGuiHost(ctx);

    // Apply any session-scoped overrides from the active branch history
    for (const entry of ctx.sessionManager.getBranch()) {
      const custom = entry as { type?: string; customType?: string; data?: SessionStateEntry };
      if (custom.type === "custom" && custom.customType === STATE_ENTRY_TYPE && custom.data) {
        if (isSvgActivation(custom.data.activation)) {
          state.activation = custom.data.activation;
        } else if (typeof custom.data.enabled === "boolean") {
          state.activation = custom.data.enabled ? "auto" : "off";
        }
        if (isSvgTheme(custom.data.theme)) state.theme = custom.data.theme;
        if (typeof custom.data.autoRepair === "boolean") state.autoRepair = custom.data.autoRepair;
      }
    }
  }

  function persistState(): void {
    try {
      saveConfig(agentDir, state);
    } catch {
      // Non-fatal: keep session state even if global config path is read-only
    }
    pi.appendEntry<SessionStateEntry>(STATE_ENTRY_TYPE, {
      activation: state.activation,
      theme: state.theme,
      autoRepair: state.autoRepair,
    });
  }

  pi.on("session_start", async (_event, ctx) => {
    restoreSessionState(ctx);
    cliNoSvgOverride = pi.getFlag("no-svg") === true;
    updateStatus(ctx);
  });

  pi.on("session_tree", async (_event, ctx) => {
    restoreSessionState(ctx);
    updateStatus(ctx);
  });

  pi.on("before_agent_start", async (rawEvent, ctx) => {
    const event = rawEvent as BeforeAgentStartCompatEvent;
    hostDetection = detectGuiHost(ctx);
    const sections = event.systemPromptOptions?.sections;

    if (!isEffectivelyEnabled(ctx)) {
      if (sections) {
        delete sections[PROMPT_SECTION_KEY];
      }
      return;
    }

    const prompt = buildSvgVisualsPrompt(state.theme);
    if (sections) {
      // Preferred path (@earendil-works/pi-coding-agent): structured, prompt-cache-friendly section
      sections[PROMPT_SECTION_KEY] = prompt;
      return;
    }

    // Compatibility fallback (@mariozechner/pi-coding-agent): append tagged section to systemPrompt
    if (typeof event.systemPrompt === "string") {
      return {
        systemPrompt: `${event.systemPrompt}\n\n<${PROMPT_SECTION_KEY}>\n${prompt}\n</${PROMPT_SECTION_KEY}>`,
      };
    }
  });

  pi.on("message_end", async (event) => {
    if (!state.autoRepair || event.message.role !== "assistant") return;

    const content = event.message.content;
    if (!Array.isArray(content)) return;

    let changed = false;
    const nextContent = content.map((part) => {
      if (
        typeof part === "object" &&
        part !== null &&
        part.type === "text" &&
        typeof part.text === "string"
      ) {
        const repaired = repairAssistantMarkdown(part.text);
        if (repaired.changed) {
          changed = true;
          return { ...part, text: repaired.text };
        }
      }
      return part;
    });

    if (!changed) return;

    return {
      message: {
        ...event.message,
        content: nextContent,
      },
    };
  });

  pi.registerCommand("svg", {
    description: "Control inline SVG visuals (auto|on|off|status|theme|repair|check|export)",
    getArgumentCompletions: (prefix) => {
      const candidates = [
        { value: "status", label: "status", description: "Show current SVG visual & host settings" },
        { value: "auto", label: "auto", description: "GUI-only auto-detect (default; off in terminal TUI)" },
        { value: "on", label: "on", description: "Force enable in all environments (including terminal TUI)" },
        { value: "off", label: "off", description: "Disable inline SVG visual guidance everywhere" },
        { value: "theme light", label: "theme light", description: "Light editorial color palette" },
        { value: "theme dark", label: "theme dark", description: "Dark GUI color palette" },
        { value: "theme neutral", label: "theme neutral", description: "Universal light/dark adaptive palette" },
        { value: "repair on", label: "repair on", description: "Auto-repair unclosed SVG fences & XML" },
        { value: "repair off", label: "repair off", description: "Disable silent SVG auto-repair" },
        { value: "check", label: "check", description: "Validate SVGs in the latest assistant reply" },
        { value: "export", label: "export [dir]", description: `Save latest reply's SVGs (default: ${DEFAULT_EXPORT_DIR})` },
      ];
      const normalized = prefix.trim().toLowerCase();
      return candidates.filter((c) => c.value.startsWith(normalized));
    },
    handler: async (args, ctx) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const sub = (tokens[0] ?? "status").toLowerCase();
      hostDetection = detectGuiHost(ctx);

      if (sub === "status") {
        const latest = getLatestAssistantMarkdown(ctx);
        const blocks = latest ? extractSvgBlocks(latest) : [];
        let statusLabel = "OFF";
        if (cliNoSvgOverride) {
          statusLabel = "OFF (--no-svg)";
        } else if (isEffectivelyEnabled(ctx)) {
          statusLabel = state.activation === "auto" ? `ON (auto: ${hostDetection.reason})` : "ON (always)";
        } else if (state.activation === "auto") {
          statusLabel = `OFF (auto: ${hostDetection.reason})`;
        }
        const summary = [
          `pi-svg-visuals: ${statusLabel}`,
          `theme=${state.theme}`,
          `autoRepair=${state.autoRepair ? "on" : "off"}`,
          `lastReplySvgs=${blocks.length}`,
        ].join(" · ");
        ctx.ui.notify(summary, "info");
        return;
      }

      if (sub === "auto") {
        cliNoSvgOverride = false;
        state.activation = "auto";
        persistState();
        updateStatus(ctx);
        const activeMsg = hostDetection.isGui
          ? `active on this host (${hostDetection.reason})`
          : `inactive on this host (${hostDetection.reason})`;
        ctx.ui.notify(`Inline SVG visuals set to GUI auto-detect (${activeMsg}).`, "info");
        return;
      }

      if (sub === "on") {
        cliNoSvgOverride = false;
        state.activation = "always";
        persistState();
        updateStatus(ctx);
        ctx.ui.notify(`Inline SVG visuals forced ON for all hosts (theme: ${state.theme}).`, "info");
        return;
      }

      if (sub === "off") {
        cliNoSvgOverride = false;
        state.activation = "off";
        persistState();
        updateStatus(ctx);
        ctx.ui.notify("Inline SVG visuals disabled.", "info");
        return;
      }

      if (sub === "theme") {
        const requested = tokens[1]?.toLowerCase();
        if (requested) {
          if (!isSvgTheme(requested)) {
            ctx.ui.notify(`Unknown theme "${requested}". Choose: ${VALID_THEMES.join(", ")}.`, "warning");
            return;
          }
          state.theme = requested;
        } else if (ctx.hasUI) {
          const picked = await ctx.ui.select("Select SVG visual theme", [...VALID_THEMES]);
          if (!picked || !isSvgTheme(picked)) return;
          state.theme = picked;
        } else {
          ctx.ui.notify(`Usage: /svg theme <${VALID_THEMES.join("|")}>`, "warning");
          return;
        }
        persistState();
        updateStatus(ctx);
        ctx.ui.notify(`SVG visual theme set to "${state.theme}".`, "info");
        return;
      }

      if (sub === "repair") {
        const mode = tokens[1]?.toLowerCase();
        if (mode !== "on" && mode !== "off") {
          ctx.ui.notify("Usage: /svg repair <on|off>", "warning");
          return;
        }
        state.autoRepair = mode === "on";
        persistState();
        ctx.ui.notify(`SVG auto-repair ${state.autoRepair ? "enabled" : "disabled"}.`, "info");
        return;
      }

      if (sub === "check") {
        const latest = getLatestAssistantMarkdown(ctx);
        if (!latest) {
          ctx.ui.notify("No assistant reply found in this session yet.", "info");
          return;
        }
        const blocks = extractSvgBlocks(latest);
        if (blocks.length === 0) {
          ctx.ui.notify("Latest assistant reply contains no ```svg blocks.", "info");
          return;
        }

        const reports: string[] = [];
        let hasErrors = false;
        for (const block of blocks) {
          const result = validateSvgBlock(block.svg, block.closed);
          const sizeTag = result.viewBox ? ` (${result.viewBox.width}×${result.viewBox.height})` : "";
          if (result.ok) {
            if (result.warnings.length > 0) {
              reports.push(`#${block.index}${sizeTag} WARN: ${result.warnings.join("; ")}`);
            } else {
              reports.push(`#${block.index}${sizeTag} OK`);
            }
          } else {
            hasErrors = true;
            reports.push(`#${block.index}${sizeTag} ERROR: ${result.errors.join("; ")}`);
          }
        }
        ctx.ui.notify(reports.join(" | "), hasErrors ? "error" : "info");
        return;
      }

      if (sub === "export") {
        const latest = getLatestAssistantMarkdown(ctx);
        if (!latest) {
          ctx.ui.notify("No assistant reply found to export SVGs from.", "warning");
          return;
        }
        const blocks = extractSvgBlocks(latest);
        if (blocks.length === 0) {
          ctx.ui.notify("Latest assistant reply contains no ```svg blocks to export.", "info");
          return;
        }
        const targetDir = resolve(ctx.cwd, tokens.slice(1).join(" ") || DEFAULT_EXPORT_DIR);
        const exported = exportSvgBlocks(blocks, targetDir);
        ctx.ui.notify(
          `Exported ${exported.length} SVG file(s) to ${targetDir}:\n${exported.join("\n")}`,
          "info",
        );
        return;
      }

      ctx.ui.notify(
        "Usage: /svg <status|auto|on|off|theme <light|dark|neutral>|repair <on|off>|check|export [dir]>",
        "warning",
      );
    },
  });
}
