---
"politty": patch
"@politty/zod": patch
"@politty/valibot": patch
"@politty/zod-mini": patch
"@politty/loculus": patch
"@politty/standard": patch
---

Refuse a string or number option that is given no value, and an empty or blank value for a number option, instead of reading them as `true` and `""`.

`--limit` and `--limit --yes` used to reach a coercing schema as `true`, so `z.coerce.number()` read them as `1`, and `--limit=` was read as `0`: in a CLI where `0` means "no limit", `prune --limit --yes` ran with a limit of 1 and `prune --limit=` ran with none. A command now fails with `Option --limit requires a value.` (exit code 2) before its schema runs. `--limit=` and `--limit=" "` fail for a number, and `--name=` is still the empty string for a string.

Options whose type can take `true` (a `z.literal(true)` flag, a union with a boolean, `z.any()`) are not affected. In a union, an option is refused only when every member of the union refuses it, so `--limit=` still reaches a member that reads a string. Array options and options declared in `globalArgs` are not checked yet.

`parseArgv` still returns `true` for such an option and now also lists its name in `missingValues`, which is absent when every value option got a value.
