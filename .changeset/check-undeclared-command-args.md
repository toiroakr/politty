---
"politty": patch
"@politty/zod": patch
"@politty/zod-mini": patch
"@politty/valibot": patch
"@politty/standard": patch
"@politty/loculus": patch
---

TypeScript now reports undeclared argument names in commands that omit a local args schema. Previously, a condition such as `if (args.verbose)` could pass type checking even when the CLI did not define `verbose`.
