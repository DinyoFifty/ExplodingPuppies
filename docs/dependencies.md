# Dependency checks

On December 23, 2026, both `npm audit` and `npm audit --omit=dev` reported zero findings for the locked packages.

| Advisory | Resolution |
| --- | --- |
| [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), high | The Worker uses Zod Mini from `zod@4.6.7`. The fix starts at 4.6.6. Protocol 1 accepts the existing UUID shape and sparse reaction rules. |
| [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99), moderate | Removing Drizzle Kit and its loader removed esbuild 0.18.20. Run `npm ls esbuild --all` to check that all remaining copies are at least 0.25.0. |

After a dependency update, run `npm ci`, both audits and the [development checks](development.md#checks). Review changes to the Miniflare overrides and test the Wrangler bundle locally.

Keep the 16 KiB stream limit for hand arrangement and the 2 KiB limit for other commands and socket messages. The service tests check byte boundaries, defaults and collection lengths. The Worker tests compare stored room rows after rejected commands and verify that saved seats survive a restart.
