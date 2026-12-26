---
"politty": minor
"@politty/zod": minor
"@politty/zod-mini": minor
"@politty/valibot": minor
"@politty/standard": minor
"@politty/loculus": minor
---

TypeScript now reports undeclared argument names in commands that omit a local args schema. Previously, a condition such as `if (args.verbose)` could pass type checking even when the CLI did not define `verbose`.

If an option comes from `runMain` at runtime, make its type available to the command. For example, use `const defineAppCommand = createDefineCommand<{ verbose: boolean }>()` and define the command with `defineAppCommand`. You can also augment `GlobalArgs` or enable the content mapper on adapters that provide it. For dynamic lookups, narrow the key to a declared option name. Runtime parsing is unchanged.
