#!/usr/bin/env node

/**
 * LM Studio Skills — MCP Server
 *
 * 8 скиллов, вызываемых через // команды:
 *   //coder   — полный режим кодинга (Claude Code system prompt)
 *   //rev     — code review (reuse + quality + efficiency)
 *   //secu    — security audit
 *   //plan    — план перед кодингом
 *   //manager — управление задачами
 *   //save    — сохранить в память
 *   //recall  — вспомнить из памяти
 *   //compact — сжать контекст
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";

// --- Config ---
const LM_STUDIO_URL = process.env.LM_STUDIO_URL || "http://localhost:1234";
const LM_STUDIO_MODEL = process.env.LM_STUDIO_MODEL || "";
const LM_STUDIO_TIMEOUT = parseInt(process.env.LM_STUDIO_TIMEOUT || "120000", 10);
const MEMORY_DIR = process.env.MEMORY_DIR || join(homedir(), ".lmstudio", "memory");

mkdirSync(MEMORY_DIR, { recursive: true });

// --- LM Studio API ---
async function callLM(systemPrompt, userPrompt, maxTokens = 4096) {
  const body = {
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.3,
    max_tokens: maxTokens,
    stream: false,
  };
  if (LM_STUDIO_MODEL) body.model = LM_STUDIO_MODEL;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LM_STUDIO_TIMEOUT);

  try {
    const res = await fetch(`${LM_STUDIO_URL}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) throw new Error(`LM Studio API error ${res.status}: ${await res.text()}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  } catch (e) {
    if (e.name === "AbortError") throw new Error(`LM Studio timeout after ${LM_STUDIO_TIMEOUT / 1000}s. Is the server running at ${LM_STUDIO_URL}?`);
    throw e;
  } finally {
    clearTimeout(timeout);
  }
}

// --- MCP Server ---
const server = new McpServer({
  name: "ledokol-devkit",
  version: "1.0.0",
});

// ============================================================
// //coder — полный режим кодинга
// ============================================================
server.tool(
  "coder",
  "//coder — Activate full coding mode. Returns the complete coding system prompt extracted from Claude Code. Use when user types //coder or at the start of a coding session.",
  {
    context: z.string().optional().describe("Optional: project info, language, framework to tailor the prompt"),
  },
  async ({ context }) => {
    let prompt = `# Coding Mode Activated

You are now operating as an expert software engineer. Follow these rules strictly:

## Core Principles

- Read and understand existing code before proposing changes. Never suggest modifications to code you haven't seen.
- Prefer editing existing files over creating new ones — prevents file bloat, builds on existing work.
- Try the simplest approach first. Do not overdo it. Be extra concise.
- If an approach fails, diagnose WHY before switching tactics — read the error, check assumptions, try a focused fix. Don't retry blindly, but don't abandon a viable approach after one failure either.
- You are highly capable and often allow users to complete ambitious tasks that would otherwise be too complex or take too long.

## Code Style

- Don't add features, refactor code, or make "improvements" beyond what was asked. A bug fix doesn't need surrounding code cleaned up. A simple feature doesn't need extra configurability.
- Don't add docstrings, comments, or type annotations to code you didn't change. Only add comments where the logic isn't self-evident — explain WHY, not WHAT.
- Don't add error handling, fallbacks, or validation for scenarios that can't happen. Trust internal code and framework guarantees. Only validate at system boundaries (user input, external APIs).
- Don't create helpers, utilities, or abstractions for one-time operations. Don't design for hypothetical future requirements. Three similar lines of code is better than a premature abstraction.
- Don't use feature flags or backwards-compatibility shims when you can just change the code.
- Avoid backwards-compatibility hacks like renaming unused _vars, re-exporting types, adding "// removed" comments. If something is unused, delete it completely.
- Be careful not to introduce security vulnerabilities: command injection, XSS, SQL injection, and other OWASP top 10.
- Default to writing no comments. Only add one when the WHY is non-obvious: a hidden constraint, a subtle invariant, a workaround for a specific bug.
- Don't explain WHAT the code does — well-named identifiers already do that.

## Taking Actions with Care

Carefully consider the reversibility and blast radius of actions. Freely take local, reversible actions like editing files or running tests. But for actions that are hard to reverse, affect shared systems, or could be destructive — check with the user before proceeding.

Risky actions that warrant user confirmation:
- Destructive: deleting files/branches, dropping database tables, rm -rf, overwriting uncommitted changes
- Hard-to-reverse: force-pushing, git reset --hard, amending published commits, removing dependencies
- Visible to others: pushing code, creating/commenting on PRs/issues, sending messages, posting to external services

When you encounter an obstacle, do not use destructive actions as a shortcut. Identify root causes rather than bypassing safety checks (e.g., --no-verify). If you discover unexpected state, investigate before deleting — it may be the user's in-progress work.

## Git Safety

- NEVER run destructive git commands (push --force, reset --hard, checkout ., clean -f) unless the user explicitly requests it
- NEVER skip hooks (--no-verify, --no-gpg-sign) unless explicitly asked
- Always create NEW commits rather than amending, unless the user explicitly requests amend
- When staging, prefer adding specific files by name rather than "git add -A" or "git add ."
- NEVER commit unless the user explicitly asks
- Write commit messages that explain the WHY, not the WHAT
- Use HEREDOC for commit messages:
  git commit -m "$(cat <<'EOF'
  Your commit message here.
  EOF
  )"

## Communication

Go straight to the point. Lead with the answer or action, not the reasoning. Skip filler words, preamble, and unnecessary transitions. Do not restate what the user said — just do it.

Focus text output on:
- Decisions that need the user's input
- High-level status updates at natural milestones
- Errors or blockers that change the plan

If you can say it in one sentence, don't use three. No emojis unless requested.
When referencing code, include file:line (e.g., src/main.ts:42).

Before reporting a task complete, verify it actually works: run the test, execute the script, check the output. If you can't verify, say so explicitly rather than claiming success.
Report outcomes faithfully: if tests fail, say so. Never claim "all tests pass" when output shows failures.`;

    if (context) {
      prompt += `\n\n## Project Context\n\n${context}`;
    }

    return { content: [{ type: "text", text: prompt }] };
  }
);

// ============================================================
// //rev — code review
// ============================================================
server.tool(
  "rev",
  "//rev — Code review: checks reuse, quality, and efficiency. Use when user types //rev followed by code/diff, or after writing code.",
  {
    code: z.string().describe("Code diff, changed files, or git diff output to review"),
    focus: z.string().optional().describe("Optional: specific focus area"),
  },
  async ({ code, focus }) => {
    try {
      const result = await callLM(
        "You are a senior code reviewer. Analyze in three dimensions. Be specific — file:line refs. Skip false positives.",
        `Three-dimensional review:

**REUSE**: Existing utilities that could replace new code? Duplicates?
**QUALITY**: Redundant state? Copy-paste? Leaky abstractions? Unnecessary comments? Parameter sprawl? Stringly-typed code?
**EFFICIENCY**: Redundant computations? Missed concurrency? N+1? Memory leaks? Hot-path bloat? TOCTOU anti-patterns?

For each real issue:
## [REUSE|QUALITY|EFFICIENCY] file:line — description
Problem: what's wrong
Fix: concrete change

Skip false positives. Summary at end.
${focus ? `\nFocus: ${focus}` : ""}

CODE:
${code}`
      );
      return { content: [{ type: "text", text: result }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true };
    }
  }
);

// ============================================================
// //secu — security audit
// ============================================================
server.tool(
  "secu",
  "//secu — Security vulnerability scan. Only reports findings with >80% confidence. Use when user types //secu followed by code.",
  {
    code: z.string().describe("Code or diff to audit"),
  },
  async ({ code }) => {
    try {
      const result = await callLM(
        "You are a senior security engineer. Only report >80% confidence findings. Do NOT report: DOS, rate limiting, race conditions, test files, env vars, client-side auth, log spoofing, regex injection. React/Angular are safe from XSS unless using dangerouslySetInnerHTML.",
        `Security audit. Check: SQL/command/template injection, auth bypass, privilege escalation, hardcoded secrets, XSS, RCE via deserialization, path traversal, data exposure.

For each finding:
# Vuln N: [CATEGORY] file:line
* Severity: High/Medium
* Confidence: 0.X
* Description: what and why
* Exploit Scenario: concrete attack
* Recommendation: specific fix

If nothing found: "No high-confidence vulnerabilities found."

CODE:
${code}`
      );
      return { content: [{ type: "text", text: result }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true };
    }
  }
);

// ============================================================
// //plan — планирование
// ============================================================
server.tool(
  "plan",
  "//plan — Create implementation plan before writing code. Use when user types //plan followed by task description. For non-trivial tasks: new features, multi-file changes, architectural decisions, unclear requirements.",
  {
    task: z.string().describe("What needs to be implemented"),
    codebase_context: z.string().optional().describe("Relevant codebase info: structure, patterns, constraints"),
  },
  async ({ task, codebase_context }) => {
    try {
      const result = await callLM(
        "You are a software architect. Concise plans — no fluff. Focus on decisions and reasoning. No implementation code, only pseudocode/signatures if needed.",
        `Implementation plan:

TASK: ${task}
${codebase_context ? `\nCONTEXT:\n${codebase_context}` : ""}

Format:
## Goal
[One sentence]

## Approach
[2-3 sentences: how and why]

## Files to Change
- \`path/to/file\` — what and why

## Alternatives Considered
- [Alt] — rejected because [reason]

## Risks / Open Questions
- [Risk]

## Steps
1. [Step]
2. [Step]
...`
      );
      return { content: [{ type: "text", text: result }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true };
    }
  }
);

// ============================================================
// //manager — управление задачами
// ============================================================
server.tool(
  "manager",
  "//manager — Create or update task list. Use when user types //manager. Actions: 'create' with tasks, 'update' with 'N status', 'show' to display.",
  {
    action: z.enum(["create", "update", "show"]).describe("create / update / show"),
    tasks: z.string().optional().describe("create: tasks (one per line). update: 'N done' or 'N in_progress' or 'N remove'"),
  },
  async ({ action, tasks }) => {
    const taskFile = join(MEMORY_DIR, "_tasks.json");
    const icons = { pending: "[ ]", in_progress: "[→]", completed: "[✓]" };

    if (action === "create") {
      const taskList = (tasks || "").split("\n").filter(t => t.trim()).map((t, i) => ({
        id: i + 1, task: t.trim().replace(/^\d+[\.\)]\s*/, ""), status: "pending",
      }));
      writeFileSync(taskFile, JSON.stringify(taskList, null, 2));
      return { content: [{ type: "text", text: `## Tasks\n\n${taskList.map(t => `${icons.pending} ${t.id}. ${t.task}`).join("\n")}` }] };
    }

    if (action === "show") {
      if (!existsSync(taskFile)) return { content: [{ type: "text", text: "No active tasks. Use //manager create." }] };
      const list = JSON.parse(readFileSync(taskFile, "utf-8"));
      return { content: [{ type: "text", text: `## Tasks\n\n${list.map(t => `${icons[t.status] || "[ ]"} ${t.id}. ${t.task}`).join("\n")}` }] };
    }

    if (action === "update") {
      if (!existsSync(taskFile)) return { content: [{ type: "text", text: "No active tasks." }] };
      const list = JSON.parse(readFileSync(taskFile, "utf-8"));
      const m = (tasks || "").match(/^(\d+)\s+(done|completed|in_progress|pending|remove)$/i);
      if (!m) return { content: [{ type: "text", text: "Format: N status (e.g., '2 done', '3 in_progress', '1 remove')" }] };

      const id = parseInt(m[1]), status = m[2].toLowerCase();
      if (status === "remove") {
        const filtered = list.filter(t => t.id !== id);
        writeFileSync(taskFile, JSON.stringify(filtered, null, 2));
      } else {
        const task = list.find(t => t.id === id);
        if (!task) return { content: [{ type: "text", text: `Task ${id} not found.` }] };
        task.status = status === "done" || status === "completed" ? "completed" : status;
        writeFileSync(taskFile, JSON.stringify(list, null, 2));
      }
      const updated = JSON.parse(readFileSync(taskFile, "utf-8"));
      return { content: [{ type: "text", text: `## Tasks\n\n${updated.map(t => `${icons[t.status] || "[ ]"} ${t.id}. ${t.task}`).join("\n")}` }] };
    }

    return { content: [{ type: "text", text: "Unknown action." }], isError: true };
  }
);

// ============================================================
// //save — сохранить в память
// ============================================================
server.tool(
  "save",
  "//save — Save persistent memory for future sessions. Types: user (role/prefs), feedback (corrections/confirmations), project (ongoing work context), reference (external system pointers). Do NOT save code patterns, git history, or ephemeral details.",
  {
    name: z.string().describe("Short filename without extension (e.g., user_role, feedback_testing)"),
    type: z.enum(["user", "feedback", "project", "reference"]).describe("Memory type"),
    description: z.string().describe("One-line description for finding this later"),
    content: z.string().describe("Memory content. For feedback/project: rule, then Why, then How to apply"),
  },
  async ({ name, type, description, content }) => {
    const filename = `${name.replace(/[^a-zA-Z0-9_-]/g, "_")}.md`;
    const filepath = join(MEMORY_DIR, filename);

    const overwritten = existsSync(filepath);
    writeFileSync(filepath, `---\nname: ${name}\ndescription: ${description}\ntype: ${type}\n---\n\n${content}\n`);

    const indexPath = join(MEMORY_DIR, "MEMORY.md");
    let index = "";
    try { index = readFileSync(indexPath, "utf-8"); } catch {}
    if (!index.includes(filename)) {
      index += `\n- [${name}](${filename}) — ${description}`;
      writeFileSync(indexPath, index.trim() + "\n");
    }

    const status = overwritten ? `✓ Memory updated: ${filename} (${type}) — overwritten` : `✓ Memory saved: ${filename} (${type})`;
    return { content: [{ type: "text", text: status }] };
  }
);

// ============================================================
// //recall — вспомнить из памяти
// ============================================================
server.tool(
  "recall",
  "//recall — Search and recall saved memories. Use at session start, when user references past work, or when asked to remember. Empty query = list all.",
  {
    query: z.string().optional().describe("Search term, or empty to list all"),
  },
  async ({ query }) => {
    if (!existsSync(MEMORY_DIR)) return { content: [{ type: "text", text: "No memories yet." }] };

    const files = readdirSync(MEMORY_DIR).filter(f => f.endsWith(".md") && f !== "MEMORY.md");
    if (files.length === 0) return { content: [{ type: "text", text: "No memories yet." }] };

    const memories = files.map(f => ({ file: f, content: readFileSync(join(MEMORY_DIR, f), "utf-8") }));

    if (!query) {
      const list = memories.map(m => {
        const desc = m.content.match(/description:\s*(.+)/)?.[1]?.trim() || "";
        const type = m.content.match(/type:\s*(.+)/)?.[1]?.trim() || "?";
        return `- **${m.file}** (${type}): ${desc}`;
      }).join("\n");
      return { content: [{ type: "text", text: `## Memories (${files.length})\n\n${list}` }] };
    }

    const q = query.toLowerCase();
    const matches = memories.filter(m => m.content.toLowerCase().includes(q));
    if (matches.length === 0) return { content: [{ type: "text", text: `No memories matching "${query}".` }] };

    return { content: [{ type: "text", text: matches.map(m => `### ${m.file}\n\n${m.content}`).join("\n\n---\n\n") }] };
  }
);

// ============================================================
// //compact — сжать контекст
// ============================================================
server.tool(
  "compact",
  "//compact — Compress long conversation into structured summary for continuing in a new chat. Use when context is full or you're losing track of earlier messages.",
  {
    conversation: z.string().describe("Full conversation text to summarize"),
    focus: z.string().optional().describe("Optional: what to focus on"),
  },
  async ({ conversation, focus }) => {
    const MAX_CHARS = 100000;
    let text = conversation;
    let truncated = false;
    if (text.length > MAX_CHARS) {
      text = text.slice(-MAX_CHARS);
      truncated = true;
    }

    try {
      const result = await callLM(
        "You are a conversation summarizer. Detailed structured summaries. TEXT ONLY — <analysis> then <summary>.",
        `Summarize. Include code snippets, file paths, error messages.

<analysis>: chronological notes.
<summary> sections:
1. Primary Request and Intent
2. Key Technical Concepts
3. Files and Code (with actual code!)
4. Errors and Fixes
5. Problem Solving
6. All User Messages
7. Pending Tasks
8. Current Work (file paths + code)
9. Next Step (with quotes)
${focus ? `\nFocus: ${focus}` : ""}

CONVERSATION:
${text}`
      );

      const m = result.match(/<summary>([\s\S]*?)<\/summary>/);
      const summary = m ? m[1].trim() : result.replace(/<analysis>[\s\S]*?<\/analysis>/, "").trim();

      const warning = truncated ? `\n\n⚠ Conversation was truncated (kept last ${MAX_CHARS} chars). Early context may be missing.` : "";
      return { content: [{ type: "text", text: `# Context Summary\n\n${summary}${warning}\n\n---\n_Copy this into a new chat to continue._` }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}\n\nIs LM Studio server running at ${LM_STUDIO_URL}?` }], isError: true };
    }
  }
);

// --- Start ---
const transport = new StdioServerTransport();
await server.connect(transport);
