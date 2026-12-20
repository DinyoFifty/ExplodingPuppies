# Exploding Puppies

## Project/Workspace rule for turn 1

On every first turn, including short bug prompts, use read-only metadata and handoff
lookups first. Before ANY edits or tests, print each item on its own line.

- Repo owner/name
- Active branch
- Latest full SHA on that branch
- Target and baseline SHAs when supplied, each on its own line
- Active token and output caps below
- Batch and no-touch scope (use N/A for unbatched work or MISSING if required)

Verify supplied anchors. Stop and report any missing or mismatched required anchor.
Flag prompt vs. handoff conflicts in one line before editing. Stop on unresolved
ambiguity. State any safe assumption in one line. Never infer permission to expand scope.

## Context limits

- Hard cap this file at 4,096 bytes. Use `rg -n` or `grep -n` first, then narrow
  ranges such as `sed -n '30,55p'`. Limit each read to 80 lines or 4,096 bytes,
  whichever comes first. No full-file dumps.
- Redact first. Cap log output at 2,048 bytes per command. Keep the real exit code
  and first actionable error. Mark truncation. Reuse findings.
- Diff-only replies, at most 300 tokens. Give changed paths, evidence and blockers.
  Omit unchanged context and raw logs.

## Before and during a change

- Read the relevant STATUS.md and NEXT_BATCH.md entries. For UI, audio, sync or layout
  bugs require a control label, file path, test ID, room code, screenshot or clip.
  Without one, stop and list the missing pointer options before editing.
- Plan before editing risky boundaries (state, persistence, network, release, privacy).
  Name the failure, allowed files, invariant and focused check.
- Fix the class in one targeted pass. Trace the shared component, sibling slots
  `Card 1` through `Card 8`, modal previews and `God Dog` / `Devil Dog` backs.
  Protect card-back IP. Use only original or licensed art, avoid copied branding
  and check contrast at hand and preview sizes. Keep hidden information private.
- Never edit across batches. For a frozen sibling, emit exactly one line per finding.

  `CONFLICT (no-touch): <file/symbol> owned by <batch>; skipping.`

  Skip that file. Append the line to Open risks in both handoffs. If ownership is
  unclear, stop and identify the missing owner.
- No hand edits to generated builds or lockfiles. Never mask errors, mock silently,
  weaken tests, remove telemetry kill switches or rate limits, or rewrite history.
  Report Git history bloat separately.
- Keep logs redacted. Never expose secrets or PII. Crop out or irreversibly blur
  Contact AutoFill strips before saving or sharing fixtures. Check every frame.

## Quick Verification

Run one scoped verification loop per batch. Set `start` to the pre-edit branch SHA.
Check `git status --short`, `git diff --name-status "$start"` and `git diff --check "$start"`.
With GitHub only, compare the same range and check paths and whitespace in the diff.
Check `wc -c AGENTS.md` and both handoff SHAs for docs. For code, run relevant tests
and build checks. Report failures and skipped checks explicitly.
Separate **Built** (changes made) from **Verified** (checks run and results).

## References

Consult these GitHub repositories only as needed.

- For instructions and review, use agentsmd/agents.md, Austin1serb/agents-md,
  joetawil7/first-pass, rodrigorjsf/agent-engineering-toolkit.
- For planning and context, use RimantasZ/contextspy,
  KhurramDevOps/prompt_and_context_engineering and
  muratcankoylan/Agent-Skills-for-Context-Engineering.
- Batch 0 selected rtk-ai/rtk (command summaries), redhat-et/ripwire
  (narrow searches), jgravelle/jcodemunch-mcp (symbol reads), nadimtuhin/claude-token-optimizer
  (short startup rules). Reuse these token-optimization picks in Batches 1-4.
  Do not rescan the topic.
