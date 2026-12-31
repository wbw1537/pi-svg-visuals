import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  exportSvgBlocks,
  extractSvgBlocks,
  repairAssistantMarkdown,
  validateSvgBlock,
} from "../extensions/svg-utils.ts";
import { buildSvgVisualsPrompt } from "../extensions/prompt.ts";
import {
  DEFAULT_CONFIG,
  detectGuiHost,
  getConfigPath,
  loadConfig,
  resolveAgentDir,
  saveConfig,
} from "../extensions/config.ts";
import piSvgVisuals from "../extensions/index.ts";

const VALID_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 200" width="780" height="200">
  <g font-family="sans-serif">
    <rect x="4" y="4" width="200" height="80" rx="10" fill="#eef2ff" stroke="#818cf8"/>
    <text x="20" y="48" font-size="14" fill="#312e81">Hello &amp; World</text>
  </g>
</svg>`;

test("extractSvgBlocks finds multiple top-level svg fences and ignores nested markdown examples", () => {
  const md = [
    "Intro text.",
    "",
    "```svg",
    VALID_SVG,
    "```",
    "",
    "Example fence inside 4-backtick markdown:",
    "````markdown",
    "```svg",
    "<svg></svg>",
    "```",
    "````",
    "",
    "~~~svg",
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 120"><rect x="4" y="4" width="100" height="40"/></svg>',
    "~~~",
  ].join("\n");

  const blocks = extractSvgBlocks(md);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].closed, true);
  assert.equal(blocks[1].closed, true);
  assert.match(blocks[1].svg, /viewBox="0 0 780 120"/);
});

test("repairAssistantMarkdown is byte-identical on valid SVG markdown", () => {
  const md = `Here is a visual:\n\n\`\`\`svg\n${VALID_SVG}\n\`\`\`\n\nFollow-up prose.`;
  const res = repairAssistantMarkdown(md);
  assert.equal(res.changed, false);
  assert.equal(res.text, md);
  assert.deepEqual(res.fixes, []);
});

test("repairAssistantMarkdown inserts missing closing fence after </svg> before prose or ---", () => {
  const broken = [
    "Overview:",
    "",
    "```svg",
    VALID_SVG,
    "---",
    "### Next Heading",
    "More explanation.",
  ].join("\n");

  const res = repairAssistantMarkdown(broken);
  assert.equal(res.changed, true);
  assert.ok(res.fixes.some((f) => f.includes("missing closing fence")));

  const blocks = extractSvgBlocks(res.text);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].closed, true);
  assert.ok(res.text.includes("</svg>\n```\n---\n### Next Heading"));
});

test("repairAssistantMarkdown splits closing fence stuck on the </svg> line", () => {
  const broken = `\`\`\`svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 100"></svg>\`\`\`\nDone.`;
  const res = repairAssistantMarkdown(broken);
  assert.equal(res.changed, true);
  assert.ok(res.text.includes("</svg>\n```\nDone."));
});

test("repairAssistantMarkdown adds missing xmlns and escapes bare ampersands without double-escaping", () => {
  const broken = [
    "```svg",
    '<svg viewBox="0 0 780 120" width="780" height="120">',
    '  <text x="10" y="30">R&D &amp; QA &lt; 10 &#x27;ok&#39;</text>',
    "</svg>",
    "```",
  ].join("\n");

  const res = repairAssistantMarkdown(broken);
  assert.equal(res.changed, true);
  assert.ok(res.text.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(res.text.includes("R&amp;D &amp; QA &lt; 10 &#x27;ok&#39;"));
  assert.ok(!res.text.includes("&amp;amp;"));
});

test("validateSvgBlock catches oversized height, script tags, external href, and XML mismatches", () => {
  const ok = validateSvgBlock(VALID_SVG, true);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.warnings, []);
  assert.deepEqual(ok.viewBox, { width: 780, height: 200 });

  const tall = validateSvgBlock(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 700"><rect x="4" y="4" width="10" height="10"/></svg>',
    true,
  );
  assert.equal(tall.ok, true);
  assert.ok(tall.warnings.some((w) => w.includes("exceeds 560px")));

  const bad = validateSvgBlock(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><image href="https://example.com/a.png"/></svg>',
    true,
  );
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes("<script>")));
  assert.ok(bad.warnings.some((w) => w.includes("external HTTP(S)")));

  const mismatched = validateSvgBlock(
    '<svg xmlns="http://www.w3.org/2000/svg"><g><rect x="0" y="0" width="10" height="10"></g></svg>',
    true,
  );
  assert.equal(mismatched.ok, false);
  assert.ok(mismatched.errors.some((e) => e.includes("Mismatched XML")));
});

test("exportSvgBlocks writes valid .svg files to disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-svg-visuals-export-"));
  try {
    const blocks = extractSvgBlocks(`\`\`\`svg\n${VALID_SVG}\n\`\`\``);
    const saved = exportSvgBlocks(blocks, dir, "test");
    assert.equal(saved.length, 1);
    const content = readFileSync(saved[0], "utf8");
    assert.ok(content.includes('xmlns="http://www.w3.org/2000/svg"'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("buildSvgVisualsPrompt supports all themes, stays compact, and preserves open-ended freedom", () => {
  for (const theme of ["light", "dark", "neutral"]) {
    const prompt = buildSvgVisualsPrompt(theme);
    assert.ok(prompt.includes("Visual Reasoning"));
    assert.ok(prompt.includes("Anti-Patterns"));
    assert.ok(prompt.includes("Let geometry carry meaning"));
    assert.ok(prompt.includes("These are cues, not presets"));
    assert.ok(prompt.includes("no extra tool or skill call is needed"));
    assert.ok(prompt.includes("One figure, one claim"));
    assert.ok(!prompt.includes("2–3"));
    assert.ok(prompt.includes('viewBox="0 0 780 H"'));
    assert.ok(prompt.includes("H <= 560"));
    assert.ok(prompt.includes("You decide freely"));
    assert.ok(prompt.includes("never confine yourself to a fixed menu"));
    assert.ok(prompt.length < 2800, `expected compact prompt (<2800 chars), got ${prompt.length}`);
  }
  assert.ok(buildSvgVisualsPrompt("dark").includes("#1e293b"));
  assert.ok(buildSvgVisualsPrompt("light").includes("#111827"));
  assert.ok(buildSvgVisualsPrompt("neutral").includes("(Adaptive)"));
});

test("detectGuiHost distinguishes GUI hosts from terminal TUI and headless/subagent runs", () => {
  // Terminal CLI TUI (even if user exported PI_WEB_HOSTNAME in ~/.zshrc)
  assert.deepEqual(
    detectGuiHost(
      { hasUI: true, mode: "tui" },
      { PI_WEB_HOSTNAME: "0.0.0.0" },
      { stdoutIsTTY: true, processTitle: "pi" },
    ),
    { isGui: false, reason: "terminal-tui" },
  );

  // @agegr/pi-web launched via pi-web CLI or Next.js server
  assert.deepEqual(
    detectGuiHost(
      { hasUI: true, mode: "tui" },
      { PI_WEB_LAUNCHER_IPC: "1" },
      { stdoutIsTTY: false, processTitle: "next-server (v16.5.1)" },
    ),
    { isGui: true, reason: "pi-web" },
  );
  assert.deepEqual(
    detectGuiHost(
      { hasUI: true, mode: "tui" },
      { NEXT_RUNTIME: "nodejs" },
      { stdoutIsTTY: true, processTitle: "next-server" },
    ),
    { isGui: true, reason: "pi-web" },
  );

  // RPC-based web/desktop GUIs
  assert.deepEqual(
    detectGuiHost({ hasUI: true, mode: "rpc" }, {}, { stdoutIsTTY: false, processTitle: "pi" }),
    { isGui: true, reason: "rpc" },
  );

  // Embedded non-TTY UI host
  assert.deepEqual(
    detectGuiHost({ hasUI: true, mode: "tui" }, {}, { stdoutIsTTY: false, processTitle: "node" }),
    { isGui: true, reason: "non-tty-ui" },
  );

  // Headless print/json or subagent child (hasUI: false)
  assert.deepEqual(
    detectGuiHost(
      { hasUI: false, mode: "tui" },
      { NEXT_RUNTIME: "nodejs", PI_WEB_LAUNCHER_IPC: "1" },
      { stdoutIsTTY: false, processTitle: "next-server" },
    ),
    { isGui: false, reason: "headless" },
  );
  assert.deepEqual(
    detectGuiHost({ hasUI: true, mode: "print" }, {}, { stdoutIsTTY: false, processTitle: "pi" }),
    { isGui: false, reason: "headless" },
  );

  // Explicit env overrides
  assert.deepEqual(
    detectGuiHost({ hasUI: true, mode: "tui" }, { PI_SVG_VISUALS_GUI: "1" }, { stdoutIsTTY: true, processTitle: "pi" }),
    { isGui: true, reason: "PI_SVG_VISUALS_GUI" },
  );
  assert.deepEqual(
    detectGuiHost({ hasUI: true, mode: "rpc" }, { PI_SVG_VISUALS_GUI: "0" }, { stdoutIsTTY: false, processTitle: "pi" }),
    { isGui: false, reason: "PI_SVG_VISUALS_GUI=0" },
  );
});

test("resolveAgentDir expands leading ~ and respects PI_CODING_AGENT_DIR", () => {
  assert.equal(resolveAgentDir({}, "/Users/alice"), "/Users/alice/.pi/agent");
  assert.equal(resolveAgentDir({ PI_CODING_AGENT_DIR: "~" }, "/Users/alice"), "/Users/alice");
  assert.equal(
    resolveAgentDir({ PI_CODING_AGENT_DIR: "~/custom-agent" }, "/Users/alice"),
    "/Users/alice/custom-agent",
  );
  assert.equal(
    resolveAgentDir({ PI_CODING_AGENT_DIR: "/opt/pi-agent" }, "/Users/alice"),
    "/opt/pi-agent",
  );
});

test("config load/save round-trips cleanly, migrates legacy enabled field, and falls back safely", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-svg-visuals-cfg-"));
  try {
    assert.deepEqual(loadConfig(dir), DEFAULT_CONFIG);
    const custom = { activation: "off", theme: "dark", autoRepair: false, showStatus: true };
    saveConfig(dir, custom);
    assert.deepEqual(loadConfig(dir), custom);

    // Legacy v0.1.0 config migration
    writeFileSync(getConfigPath(dir), JSON.stringify({ enabled: false, theme: "neutral" }), "utf8");
    assert.equal(loadConfig(dir).activation, "off");
    assert.equal(loadConfig(dir).theme, "neutral");
    writeFileSync(getConfigPath(dir), JSON.stringify({ enabled: true, theme: "light" }), "utf8");
    assert.equal(loadConfig(dir).activation, "auto");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extension registers handlers, injects prompt only in GUI hosts under auto, and repairs broken assistant SVG", async () => {
  const handlers = new Map();
  const commands = new Map();
  const flags = new Map();

  const mockPi = {
    registerFlag(name, def) {
      flags.set(name, def);
    },
    getFlag() {
      return false;
    },
    on(event, fn) {
      handlers.set(event, fn);
    },
    registerCommand(name, def) {
      commands.set(name, def);
    },
    appendEntry() {},
  };

  piSvgVisuals(mockPi);
  assert.ok(flags.has("no-svg"));
  assert.ok(commands.has("svg"));
  assert.ok(handlers.has("session_start"));
  assert.ok(handlers.has("before_agent_start"));
  assert.ok(handlers.has("message_end"));

  // Headless / subagent ctx (hasUI: false) must NOT receive the SVG prompt
  const headlessEvent = { systemPromptOptions: { sections: {} } };
  await handlers.get("before_agent_start")(headlessEvent, { hasUI: false, mode: "print" });
  assert.equal(headlessEvent.systemPromptOptions.sections.svg_visuals, undefined);

  // GUI host (mode: "rpc", hasUI: true) receives the SVG prompt via structured section
  const beforeEvent = { systemPromptOptions: { sections: {} } };
  await handlers.get("before_agent_start")(beforeEvent, { hasUI: true, mode: "rpc" });
  assert.ok(typeof beforeEvent.systemPromptOptions.sections.svg_visuals === "string");
  assert.ok(beforeEvent.systemPromptOptions.sections.svg_visuals.includes("Anti-Patterns"));

  // Legacy host (@mariozechner/pi-coding-agent) without systemPromptOptions falls back to systemPrompt
  const legacyEvent = { systemPrompt: "Base prompt" };
  const legacyResult = await handlers.get("before_agent_start")(legacyEvent, { hasUI: true, mode: "rpc" });
  assert.ok(legacyResult?.systemPrompt?.startsWith("Base prompt\n\n<svg_visuals>\n"));
  assert.ok(legacyResult?.systemPrompt?.endsWith("\n</svg_visuals>"));

  // Simulate message_end with unclosed svg fence
  const msgEvent = {
    message: {
      role: "assistant",
      content: [
        {
          type: "text",
          text: `\`\`\`svg\n<svg viewBox="0 0 780 100"><text x="10" y="30">A & B</text></svg>\nNext paragraph.`,
        },
      ],
    },
  };
  const replaced = await handlers.get("message_end")(msgEvent, {});
  assert.ok(replaced?.message);
  const fixedText = replaced.message.content[0].text;
  assert.ok(fixedText.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(fixedText.includes("A &amp; B"));
  assert.ok(fixedText.includes("</svg>\n```\nNext paragraph."));
});

test("regression: repair preserves quoted '>' in <svg> attrs, CDATA '&', and comments containing </svg>", () => {
  const validTricky = [
    "```svg",
    '<svg data-label="a > b" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 140">',
    "  <!-- </svg> -->",
    "  <style><![CDATA[.x { content: 'A & B'; }]]></style>",
    '  <rect data-label="x > y" x="4" y="4" width="120" height="40"/>',
    "</svg>",
    "```",
  ].join("\n");

  const repaired = repairAssistantMarkdown(validTricky);
  assert.equal(repaired.changed, false);
  assert.equal(repaired.text, validTricky);

  const blocks = extractSvgBlocks(validTricky);
  assert.equal(blocks.length, 1);
  const check = validateSvgBlock(blocks[0].svg, blocks[0].closed);
  assert.equal(check.ok, true);
  assert.deepEqual(check.errors, []);
});

test("regression: validateSvgBlock catches unquoted attributes and does not leak regex state into repair", () => {
  const unquoted = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 100"><rect width=10 height=10/></svg>';
  const badCheck = validateSvgBlock(unquoted, true);
  assert.equal(badCheck.ok, false);
  assert.ok(badCheck.errors.some((e) => e.includes("must be quoted")));

  // Run validation on a long SVG with a bare ampersand near its end, then repair a shorter SVG
  const longWithAmp = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 100"><text>${"x".repeat(200)} A & B</text></svg>`;
  const ampCheck = validateSvgBlock(longWithAmp, true);
  assert.equal(ampCheck.ok, false);

  const shortWithAmp = '```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 100"><text>A & B</text></svg>\n```';
  const rep = repairAssistantMarkdown(shortWithAmp);
  assert.equal(rep.changed, true);
  assert.ok(rep.text.includes("A &amp; B"));

  // Bare '<' inside text nodes must fail XML validation
  const bareLt = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 100"><text>A < B</text></svg>';
  const ltCheck = validateSvgBlock(bareLt, true);
  assert.equal(ltCheck.ok, false);
  assert.ok(ltCheck.errors.some((e) => e.includes("bare '<'")));
});

test("regression: repair preserves mixed CRLF and LF line endings byte-for-byte on valid markdown", () => {
  const mixed = `Header\r\n\n\`\`\`svg\n${VALID_SVG}\r\n\`\`\`\nFooter\r\n`;
  const rep = repairAssistantMarkdown(mixed);
  assert.equal(rep.changed, false);
  assert.equal(rep.text, mixed);
});

test("regression: exportSvgBlocks never overwrites existing files on rapid repeated exports", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-svg-visuals-collision-"));
  try {
    const blocks = extractSvgBlocks(`\`\`\`svg\n${VALID_SVG}\n\`\`\``);
    const first = exportSvgBlocks(blocks, dir, "dup");
    const second = exportSvgBlocks(blocks, dir, "dup");
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    assert.notEqual(first[0], second[0]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("regression: --no-svg does not persist activation=off across config saves, and session_tree restores branch state", async () => {
  const tmpAgentDir = mkdtempSync(join(tmpdir(), "pi-svg-visuals-agent-"));
  const prevEnv = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = tmpAgentDir;

  try {
    saveConfig(tmpAgentDir, { activation: "auto", theme: "light", autoRepair: true, showStatus: true });

    const handlers = new Map();
    const commands = new Map();
    const appended = [];
    let activeBranch = [];
    const statuses = [];
    const notifications = [];

    const mockPi = {
      registerFlag() {},
      getFlag(name) {
        return name === "no-svg";
      },
      on(event, fn) {
        handlers.set(event, fn);
      },
      registerCommand(name, def) {
        commands.set(name, def);
      },
      appendEntry(customType, data) {
        appended.push({ type: "custom", customType, data });
      },
    };

    const mockCtx = {
      hasUI: true,
      mode: "rpc",
      cwd: tmpAgentDir,
      sessionManager: {
        getBranch: () => activeBranch,
      },
      ui: {
        setStatus: (_k, v) => statuses.push(v),
        notify: (msg) => notifications.push(msg),
      },
    };

    piSvgVisuals(mockPi);
    await handlers.get("session_start")({ reason: "startup" }, mockCtx);

    // Effective state is disabled due to --no-svg
    const before1 = { systemPromptOptions: { sections: {} } };
    await handlers.get("before_agent_start")(before1, mockCtx);
    assert.equal(before1.systemPromptOptions.sections.svg_visuals, undefined);

    // Changing theme under --no-svg must NOT persist activation: "off"
    await commands.get("svg").handler("theme dark", mockCtx);
    const saved = loadConfig(tmpAgentDir);
    assert.equal(saved.activation, "auto");
    assert.equal(saved.theme, "dark");
    assert.equal(appended[appended.length - 1].data.activation, "auto");

    // Explicit /svg on clears the CLI override
    await commands.get("svg").handler("on", mockCtx);
    const before2 = { systemPromptOptions: { sections: {} } };
    await handlers.get("before_agent_start")(before2, mockCtx);
    assert.ok(before2.systemPromptOptions.sections.svg_visuals.includes("#1e293b"));

    // Navigating /tree to another branch restores that branch's state (including legacy enabled field)
    activeBranch = [
      {
        type: "custom",
        customType: "pi-svg-visuals:state",
        data: { enabled: true, theme: "neutral", autoRepair: true },
      },
    ];
    await handlers.get("session_tree")({}, mockCtx);
    const before3 = { systemPromptOptions: { sections: {} } };
    await handlers.get("before_agent_start")(before3, mockCtx);
    assert.ok(before3.systemPromptOptions.sections.svg_visuals.includes("(Adaptive)"));

    // /svg export defaults to .pi-svg-exports inside ctx.cwd
    activeBranch = [
      {
        type: "message",
        message: { role: "assistant", content: `\`\`\`svg\n${VALID_SVG}\n\`\`\`` },
      },
    ];
    await commands.get("svg").handler("export", mockCtx);
    assert.ok(notifications[notifications.length - 1].includes(join(tmpAgentDir, ".pi-svg-exports")));
  } finally {
    if (prevEnv === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevEnv;
    }
    rmSync(tmpAgentDir, { recursive: true, force: true });
  }
});
