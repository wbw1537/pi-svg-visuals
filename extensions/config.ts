import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type SvgTheme = "light" | "dark" | "neutral";
export type SvgActivation = "auto" | "always" | "off";

export interface SvgVisualsConfig {
  activation: SvgActivation;
  theme: SvgTheme;
  autoRepair: boolean;
  showStatus: boolean;
}

export interface HostDetectionContext {
  hasUI?: boolean;
  mode?: string;
}

export interface HostRuntimeSignals {
  stdoutIsTTY: boolean;
  processTitle: string;
}

export interface GuiHostDetection {
  isGui: boolean;
  reason: string;
}

export const VALID_THEMES: readonly SvgTheme[] = ["light", "dark", "neutral"];
export const VALID_ACTIVATIONS: readonly SvgActivation[] = ["auto", "always", "off"];

export const DEFAULT_CONFIG: SvgVisualsConfig = {
  activation: "auto",
  theme: "light",
  autoRepair: true,
  showStatus: true,
};

export function isSvgTheme(value: unknown): value is SvgTheme {
  return value === "light" || value === "dark" || value === "neutral";
}

export function isSvgActivation(value: unknown): value is SvgActivation {
  return value === "auto" || value === "always" || value === "off";
}

function parseBooleanEnv(value: string | undefined): boolean | null {
  if (value === undefined) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") {
    return false;
  }
  return null;
}

/**
 * Detect whether Pi is running inside a visual/GUI host capable of rendering inline ```svg
 * blocks (e.g. @agegr/pi-web, RPC-based web/desktop GUIs) vs. a plain terminal TUI or
 * headless/subagent run.
 */
export function detectGuiHost(
  ctx: HostDetectionContext,
  env: Record<string, string | undefined> = process.env,
  runtime: HostRuntimeSignals = {
    stdoutIsTTY: Boolean(process.stdout?.isTTY),
    processTitle: typeof process.title === "string" ? process.title : "",
  },
): GuiHostDetection {
  const override = parseBooleanEnv(env.PI_SVG_VISUALS_GUI);
  if (override === true) return { isGui: true, reason: "PI_SVG_VISUALS_GUI" };
  if (override === false) return { isGui: false, reason: "PI_SVG_VISUALS_GUI=0" };

  // Headless print/json modes and subagent children have no interactive UI host
  if (!ctx.hasUI || ctx.mode === "print" || ctx.mode === "json") {
    return { isGui: false, reason: "headless" };
  }

  // Standard RPC mode used by web/desktop/IDE Pi GUIs (jmfederico/pi-web, pi-gui, pi-webapp, piclaw)
  if (ctx.mode === "rpc") {
    return { isGui: true, reason: "rpc" };
  }

  // @agegr/pi-web runs Pi in-process inside a Next.js server (and intentionally sets ctx.mode = "tui")
  if (
    Boolean(env.PI_WEB_LAUNCHER_IPC) ||
    Boolean(env.NEXT_RUNTIME) ||
    runtime.processTitle.includes("next-server")
  ) {
    return { isGui: true, reason: "pi-web" };
  }

  // Any other embedded SDK/GUI host that provides a uiContext without owning a terminal TTY
  if (!runtime.stdoutIsTTY) {
    return { isGui: true, reason: "non-tty-ui" };
  }

  return { isGui: false, reason: "terminal-tui" };
}

export function resolveAgentDir(
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
): string {
  const configured = env.PI_CODING_AGENT_DIR?.trim();
  if (!configured) return join(home, ".pi", "agent");
  if (configured === "~") return home;
  if (configured.startsWith("~/") || configured.startsWith("~\\")) {
    return join(home, configured.slice(2));
  }
  return configured;
}

export function getConfigPath(agentDir: string): string {
  return join(agentDir, "pi-svg-visuals.json");
}

export function loadConfig(agentDir: string): SvgVisualsConfig {
  const filePath = getConfigPath(agentDir);
  if (!existsSync(filePath)) {
    return { ...DEFAULT_CONFIG };
  }

  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as Partial<SvgVisualsConfig> & {
      enabled?: boolean;
    };
    let activation = DEFAULT_CONFIG.activation;
    if (isSvgActivation(raw.activation)) {
      activation = raw.activation;
    } else if (typeof raw.enabled === "boolean") {
      // Backward compatibility with v0.1.0 configs that stored { enabled: boolean }
      activation = raw.enabled ? "auto" : "off";
    }

    return {
      activation,
      theme: isSvgTheme(raw.theme) ? raw.theme : DEFAULT_CONFIG.theme,
      autoRepair: typeof raw.autoRepair === "boolean" ? raw.autoRepair : DEFAULT_CONFIG.autoRepair,
      showStatus: typeof raw.showStatus === "boolean" ? raw.showStatus : DEFAULT_CONFIG.showStatus,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(agentDir: string, config: SvgVisualsConfig): void {
  const filePath = getConfigPath(agentDir);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}
