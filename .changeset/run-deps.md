---
"politty": patch
"@politty/zod": patch
"@politty/valibot": patch
"@politty/zod-mini": patch
"@politty/loculus": patch
"@politty/standard": patch
---

Add the `deps` option to `runMain` and `runCommand`. Every command receives it as `args.$deps` (non-enumerable, like `$agent`), so tests can pass fakes to `runCommand` instead of mocking modules. Type it with the second type argument of `createDefineCommand<GlobalArgs, AppDeps>()` or by extending the `Deps` interface; `runMain` and `runCommand` check `deps` against the `$deps` type of the command they are given. `runCommand` does not take `deps` from a CLI that the Vite plugin recorded, and `assertDocMatch`'s example config takes `deps` for the examples it runs.
