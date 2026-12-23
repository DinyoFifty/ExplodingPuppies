# Exploding Puppies

## Scope and startup

- Verify the repository, active branch and baseline SHA before editing. Verify any supplied anchors and stop on unresolved mismatches.
- Respect the requested scope and no-touch boundaries. State material assumptions and blockers. Never infer permission to expand scope or publish.
- Read relevant documentation in docs/ and inspect affected code before editing.

## Context efficiency

- Use rg or grep to locate symbols, then read narrow ranges (prefer at most 80 lines or 4,096 bytes per read). Avoid unnecessary full-file dumps and repeated reads.
- Redact logs first. Prefer concise command summaries, preserving exit codes and actionable errors. Mark truncation.
- Keep responses concise but include changed paths, verification evidence and blockers.

## Development

- Plan risky changes to state, persistence, networking, privacy and releases. Identify invariants and focused checks.
- Fix the underlying issue in a targeted pass. Inspect shared components and affected sibling interactions, including card prompts and special card backs.
- Preserve existing gameplay rules, hidden information, bot behavior, multiplayer synchronization and room persistence unless explicitly asked to change them.
- Preserve visual identity, artwork, mobile Safari safe areas, scrolling, HUD positioning and card interactions. Use original or licensed artwork and check contrast.
- Avoid unnecessary dependencies, duplicate code, temporary files and unrelated refactors. Use external design or development resources only as needed; do not permanently install them without approval.
- Never hand-edit generated builds or lockfiles, mask errors, silently mock behavior, weaken tests, remove telemetry safeguards or rewrite history.
- Protect secrets and personal information. Redact logs and crop or irreversibly blur sensitive AutoFill information in fixtures.

## Verification and release gate

- At the end of each implementation stage, confirm all requirements are met. Review git status, changed paths and git diff --check against the pre-edit baseline for unintended changes, duplicate code, unnecessary dependencies and temporary artifacts.
- Run applicable lint, TypeScript, unit, integration, Worker and production build checks in docs/development.md. Add targeted regression tests where coverage is insufficient. Reuse valid results and rerun affected checks after changes.
- Verify gameplay, bots, multiplayer synchronization, room persistence and mobile Safari. Check affected mobile and desktop layouts, card interactions, prompts, overlays, animations and scrolling. Test new cards against existing cards and expansion mechanics.
- Fix regressions introduced by the stage without unrelated changes.
- When authorized and required checks pass, commit and push to main with a descriptive message. Verify applicable Pages and Worker deployments and the intended live changes. Do not redeploy unaffected services unnecessarily.
- Confirm a clean repository with no temporary tooling, external design resources or installation artifacts.
- Report completed changes, passed/failed/skipped checks, regressions and fixes, final commit SHA, live deployment status and remaining issues. Distinguish local from live verification; never claim success without evidence.
- For read-only audits, report findings without modifying, committing, pushing or deploying.
- Stop on required check or deployment failures and report blockers. Do not start the next stage or unrelated work without user approval.
