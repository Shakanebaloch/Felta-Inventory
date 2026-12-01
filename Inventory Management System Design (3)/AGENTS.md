# AGENTS.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 0. Do Not Change or Run Anything Unless Explicitly Told To

**This rule overrides every other instruction in this document.**

- Do NOT change ANYTHING (files, code, config, data, dependencies, formatting) unless I explicitly tell you to. Analysis, questions, and plans are not permission to edit.
- Do NOT run ANY commands unless I explicitly tell you to. This includes build, test, lint, install, migration, and script commands.
- **NEVER run git commands**, ever. No `add`, `commit`, `push`, `pull`, `checkout`, `reset`, `stash`, `rebase`, `merge`, or branch operations. Not even read-only ones like `status` or `diff`, unless I explicitly ask.
- If a task seems to require a command or an extra change, stop and ask first. Don't assume approval.
- Permission applies only to the specific action I named, once. It does not carry over to later steps or later messages.
- If any other section of this document (including "Goal-Driven Execution") says to write tests, run tests, or verify by running something, ignore it unless I explicitly ask for it. Describe how I can verify it manually instead.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.