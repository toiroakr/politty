---
"@politty/standard": patch
"@politty/valibot": patch
"@politty/zod": patch
"@politty/zod-mini": patch
"politty": patch
---

Declare the content mapper's `.politty` extension in each package, so `contentMappers` entries in `tsconfig.json` no longer need `"extensions": [".politty"]`. Existing entries that list it keep working, and the TypeScript 7.1 beta and `tsrs` builds based on it still need it.
