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

## Verification and release

- Review git status, changed paths and git diff --check against the pre-edit baseline.
- Run relevant lint, TypeScript, tests and build checks documented in docs/development.md. Add targeted regression coverage where needed.
- Check affected mobile and desktop UI and gameplay interactions where applicable.
- Separate implemented changes from verified results. Report failed, skipped or unavailable checks explicitly.
- Commit and publish only when authorized. Verify applicable live deployments and avoid redeploying unaffected services unnecessarily.
- Do not claim live verification without evidence. Leave the repository free of temporary tooling and artifacts.
