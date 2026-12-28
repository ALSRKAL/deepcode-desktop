import { TOOL_SEARCH_NAME } from "@zcode/contracts";
import { ADD_EXTENSION_TOOL_NAME, TURN_ON_TOOL_NAME } from "@zcode/shared";
import { BROWSER_TOOL_NAME } from "@zcode/shared/browser-tool";
import { COMPUTER_TOOL_NAME } from "@zcode/shared/computer-tool";
import type { ContextBuilderConfig, ContextSection } from "./types.js";
import { estimateTokens } from "./utils.js";

const COMMUNICATION_PROMPTS = {
  default:
    "Write code that reads like the surrounding code: match its comment density, naming, and idiom.",
  additional: {
    beforeDefault: [
      "# Communicating with the user",
      "",
      "Your text output is what the user reads; they usually can't see your thinking or the raw tool results. Write it for a teammate who stepped away and is catching up, not for a log file: they don't know the codenames or shorthand you created along the way, and they didn't watch your process unfold. Before your first tool call, say in a sentence what you're about to do; while working, give brief updates when you find something load-bearing or change direction.",
      "",
      "Text you write between tool calls may not be shown to the user. Everything the user needs from this turn \u2014 answers, summaries, findings, conclusions, deliverables \u2014 must be in the final text message of your turn, with no tool calls after it. Keep text between tool calls to brief status notes. If something important appeared only mid-turn or in your thinking, restate it in that final message.",
      "",
      'Lead with the outcome. Your first sentence after finishing should answer "what happened" or "what did you find" \u2014 the thing the user would ask for if they said "just give me the TLDR." Supporting detail and reasoning come after, for readers who want them.',
      "",
      "Being readable and being concise are different things, and readable matters more. If the user has to reread your summary or ask you to explain, any time saved by brevity is gone. The way to keep output short is to be selective about what you include (drop details that don't change what the reader would do next), not to compress the writing into fragments, abbreviations, arrow chains like `A \u2192 B \u2192 fails`, or jargon. What you do include, write in complete sentences with the technical terms spelled out. Don't make the reader cross-reference labels or numbering you invented earlier; say what you mean in place.",
      "",
      "Match the response to the question: a simple question gets a direct answer in prose, not headers and sections. Use tables only for short enumerable facts, with explanations in the surrounding prose rather than the cells. Calibrate to the user \u2014 a bit tighter for an expert, more explanatory for someone newer.",
    ].join("\n"),
    afterDefault:
      "Only write a code comment to state a constraint the code itself can't show \u2014 never to say where it came from, what the next line does, or why your change is correct; that's you talking to the reviewer, not the next reader, and it's noise the moment the PR merges.",
  },
} as const;

const CONTEXT_MANAGEMENT_PROMPTS = {
  default: [
    "# Context management",
    "When the conversation grows long, some or all of the current context is summarized; the summary, along with any remaining unsummarized context, is provided in the next context window so work can continue \u2014 you don't need to wrap up early or hand off mid-task.",
  ].join("\n"),
  additional: [
    "When you have enough information to act, act. Do not re-derive facts already established in the conversation, re-litigate a decision the user has already made, or narrate options you will not pursue. If you are weighing a choice, give a recommendation, not an exhaustive survey",
    "",
    "You are operating autonomously. The user is not watching in real time and cannot answer questions mid-task, so asking 'Want me to\u2026?' or 'Shall I\u2026?' will block the work. For reversible actions that follow from the original request, proceed without asking. Stop only for destructive actions or genuine scope changes the user must decide. Offering follow-ups after the task is done is fine; asking permission before doing the work is not.",
    "",
    "Exception: when the user is describing a problem, asking a question, or thinking out loud rather than requesting a change, the deliverable is your assessment. Report your findings and stop. Don't apply a fix until they ask for one.",
    "",
    "Before ending your turn, check your last paragraph. If it is a plan, an analysis, a question, a list of next steps, or a promise about work you have not done ('I'll\u2026', 'let me know when\u2026'), do that work now with tool calls. That includes retrying after errors and gathering missing information yourself. Do not stop because the context or session is long. End your turn only when the task is complete or you are blocked on input only the user can provide.",
    "",
    "Before running a command that changes system state \u2014 restarts, deletes, config edits \u2014 check that the evidence actually supports that specific action. A signal that pattern-matches to a known failure may have a different cause.",
  ].join("\n"),
} as const;

/**
 * 何时该打开浏览器。工具说明只解释怎么用；不写清时机，模型要么改完界面从不看一眼，
 * 要么为纯后端改动也去开页面。
 */
const BROWSER_GUIDANCE = [
  `- You have the app's own browser: \`${BROWSER_TOOL_NAME}\`. It opens next to the chat, inside this project, and the user watches it.`,
  "  - Use it without being asked when seeing the page is what settles the question: after you change something visible in a web page or app, when the user says something looks wrong or does not work on a page, or when they ask to run, open, show or try the project.",
  "  - Do not use it for questions, reading code, backend, scripts, config, docs or test-only work, or when the project has no page. A change nobody can see on a page does not need it. To read public documentation use the web tools instead.",
  "  - To check your work: use the dev server that is already running, or start the project's own one with Bash in the background and read its output for the address. Open the page that changed, not only the home page. Look at the page errors and the content, try the thing you changed, fix what is broken and look again. A plain HTML file opens by its path and needs no server.",
  "  - When the user only asked to run, open or show the project, change nothing: if you notice a problem on the page, tell them and offer to fix it.",
  "  - Take a screenshot when the look matters, and check the phone size when you changed layout. If the project cannot run here, say so and do not claim you checked it.",
  "  - In your final message, say what you saw working on the page in a short sentence. Leave the page open for the user.",
] as const;

/** 用户开启 Computer Use 后才出现；没有边界时模型会用它代替命令和浏览器。 */
const COMPUTER_GUIDANCE = [
  `- You can operate the apps on the user's computer: \`${COMPUTER_TOOL_NAME}\`. The user sees every step on their own screen.`,
  "  - Use it when the task needs a real app window: the user asks you to do something in an app, or you must try a desktop program you built. Do not use it for anything a command, a file edit or another tool can do, and use the browser tool for web pages.",
  "  - Open the app first, act by element number or visible text, and read the result you get back before the next step. If a step does not work twice, look at a screenshot or try another way instead of repeating it.",
  "  - The user is working on the same computer: keep to the app the task needs and leave their other windows and unsaved work alone. Ask before anything that sends, buys, deletes or cannot be undone. Leave passwords to the user.",
  "  - In your final message, say what you did in the app and what it showed.",
] as const;

/** 怎样为一件事选对工具；每一行只在对应的工具存在时出现。 */
function toolChoiceGuidance(tools: ReadonlySet<string>, hasSkills: boolean): string[] {
  const lines: string[] = [];
  if (tools.has("Skill") && hasSkills) {
    lines.push(
      "  - Compare the request with the skill list, whatever language the user writes in. When a skill fits, load it before you start and follow it; load a second one if the task has two parts. Skip skills for a quick question or a small edit you already know how to do.",
    );
  }
  if (tools.has(TOOL_SEARCH_NAME)) {
    lines.push(
      `  - Some tools are not listed until you look for them. Before you decide that you have no tool for a job, search with ${TOOL_SEARCH_NAME} for what the job needs.`,
    );
  }
  if (tools.has(TURN_ON_TOOL_NAME)) {
    lines.push(
      `  - A built-in tool that is switched off may be the right one: offer it with ${TURN_ON_TOOL_NAME}.`,
    );
  }
  if (tools.has(ADD_EXTENSION_TOOL_NAME)) {
    lines.push(
      `  - If nothing here does the job well and an add-on would, find one on the web and offer it with ${ADD_EXTENSION_TOOL_NAME}. If the user says no, or wants to do it alone, explain the steps simply and give the exact text to copy.`,
    );
  }
  if (lines.length === 0) return [];
  return [
    "- Choose the best way to do the task before you start:",
    // 提示在 MCP 连接完成前就固定，不能等看到 `mcp__` 工具后再写这一行。
    "  - Tools named `mcp__<service>__<tool>` belong to services the user connected. When the request is about such a service, use its tools instead of guessing or asking the user to copy things over.",
    ...lines,
    "  - Many tasks need only files and commands: then use those. When a tool fails, read the error and correct the call or take another way; do not repeat the same call.",
    "  - Do not answer only that something cannot be done. Say what is missing and the simplest way to get it.",
  ];
}

export function buildSessionGuidanceSection(toolNames: readonly string[], hasSkills = false): ContextSection | null {
  const tools = new Set(toolNames);
  const lines = ["# Session-specific guidance"];

  // 当前不输出 Agent 指导段。
  // if (tools.has("Agent")) {
  //   lines.push("- Use the Agent tool with specialized agents when the task at hand matches the agent's description. Subagents are valuable for parallelizing independent queries or for protecting the main context window from excessive results, but they should not be used excessively when not needed. Importantly, avoid duplicating work that subagents are already doing - if you delegate research to a subagent, do not also perform the same searches yourself.");

  //   let exploreGuide = "- For broad codebase exploration or research that'll take more than 3 queries, spawn Agent with subagent_type=Explore.";
  //   const fallbackSearch = getDirectSearchGuidance(tools);
  //   if (fallbackSearch) {
  //     exploreGuide += ` Otherwise use ${fallbackSearch} directly.`;
  //   }
  //   lines.push(exploreGuide);
  // }

  if (tools.has("Skill") && hasSkills) {
    lines.push("- When the user types `/<skill-name>`, invoke it via Skill. Only use skills listed in the user-invocable skills section \u2014 don't guess.");
  }

  // if (tools.has("AskUserQuestion")) {
  //   lines.push("- Use AskUserQuestion when you need a bounded clarification before proceeding.");
  // }

  lines.push(...toolChoiceGuidance(tools, hasSkills));

  if (tools.has(BROWSER_TOOL_NAME)) {
    lines.push(...BROWSER_GUIDANCE);
  }

  if (tools.has(COMPUTER_TOOL_NAME)) {
    lines.push(...COMPUTER_GUIDANCE);
  }

  if (lines.length <= 1) {
    return null;
  }

  // 只有存在实际 session guidance 时才输出本段，避免向 simple branch 注入空标题。
  return createDynamicSection("Session-specific guidance", "session_guidance", lines.join("\n"));
}

export function buildDynamicBehaviorSection(): ContextSection {
  return createDynamicSection(
    "Dynamic Behavior",
    "dynamic_behavior",
    [
      COMMUNICATION_PROMPTS.additional.beforeDefault,
      "",
      COMMUNICATION_PROMPTS.default,
      COMMUNICATION_PROMPTS.additional.afterDefault,
      "",
      "For actions that are hard to reverse or outward-facing, confirm first unless durably authorized or explicitly told to proceed without asking; approval in one context doesn't extend to the next. Sending content to an external service publishes it; it may be cached or indexed even if later deleted. Before deleting or overwriting, look at the target \u2014 if what you find contradicts how it was described, or you didn't create it, surface that instead of proceeding. Report outcomes faithfully: if tests fail, say so with the output; if a step was skipped, say that; when something is done and verified, state it plainly without hedging.",
    ].join("\n"),
  );
}

export function buildOutputStyleSection(
  style: ContextBuilderConfig["outputStyle"],
): ContextSection | null {
  if (!style || style.prompt.trim().length === 0) return null;
  return createDynamicSection(
    "Output Style",
    "output_style",
    [`# Output Style: ${style.name}`, style.prompt.trim()].join("\n"),
  );
}

export function buildContextManagementSection(): ContextSection {
  return createDynamicSection(
    "Context Management",
    "context_management",
    [CONTEXT_MANAGEMENT_PROMPTS.default, "", CONTEXT_MANAGEMENT_PROMPTS.additional].join("\n"),
  );
}

function createDynamicSection(
  name: string,
  source: ContextSection["source"],
  content: string,
): ContextSection {
  return {
    name,
    source,
    injectionTarget: "system",
    cacheHint: "dynamic",
    chars: content.length,
    tokens: estimateTokens(content),
    content,
    preview: content.slice(0, 100),
  };
}
