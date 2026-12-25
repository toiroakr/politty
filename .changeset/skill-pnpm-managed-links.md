---
"@politty/loculus": patch
"@politty/standard": patch
"@politty/valibot": patch
"@politty/zod": patch
"@politty/zod-mini": patch
"politty": patch
---

Fix `skills add`, `sync`, and `remove` damaging skills that pnpm linked from a dependency. Such a skill is now left as it is with a warning, and `skills list` reports it with the status `pnpm`.

Fix `skills add` deleting the skill it just installed when `.claude/skills` is a symlink to `.agents/skills`, and leaving a partial install when another tool already occupies `.claude/skills/<name>`.
