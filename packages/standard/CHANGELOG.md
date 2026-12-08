# @politty/standard

## 0.1.2

### Patch Changes

- c1153e7: Add the `deps` option to `runMain` and `runCommand`. Every command receives it as `args.$deps` (non-enumerable, like `$agent`), so tests can pass fakes to `runCommand` instead of mocking modules. Type it with the second type argument of `createDefineCommand<GlobalArgs, AppDeps>()` or by extending the `Deps` interface; `runMain` and `runCommand` check `deps` against the `$deps` type of the command they are given. `runCommand` does not take `deps` from a CLI that the Vite plugin recorded, and `assertDocMatch`'s example config takes `deps` for the examples it runs.

## 0.1.1

### Patch Changes

- 802cdc3: chore(deps): update dependency @inquirer/prompts to v8.8.1
- 93eba97: chore(deps): update typescript
- 5c0041d: chore(deps): update typescript
