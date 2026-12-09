---
"politty": minor
"@politty/zod": minor
"@politty/valibot": minor
"@politty/zod-mini": minor
"@politty/loculus": minor
"@politty/standard": minor
---

Check the `args.$deps` type of every subcommand when its parent is defined, and let the content mapper derive `Deps` from `runMain(cli, { deps })`.

A subcommand that needs `$deps` its parent does not declare is now a type error on `subCommands` (`SubCommandNeedsDeps<...>` names both types), instead of an `args.$deps` that is `undefined` at run time. A parent made with plain `defineCommand` declares `Deps`, so a project that gives its subcommands a type with `createDefineCommand<GlobalArgs, AppDeps>()` and keeps a plain root must define the root with the same factory, extend `Deps` with `declare module`, or let the content mapper derive `Deps`. A subcommand from plain `defineCommand` needs the `Deps` interface, so it fits a parent whose `args.$deps` type is assignable to `Deps`. `lazy(meta, load)` is checked against both `meta` and the command `load` returns (`LazyCommand` and `lazy()` take the loaded command's type as a second type argument, defaulting to `AnyCommand`), and a loader that returns one of several commands is checked against each. A `runCommand<R>(...)` call still skips the check.

The content mapper reads `deps` next to `globalArgs`, so commands can use plain `defineCommand` for both. It no longer reports a `runMain` call that sets neither (`runMain(cli)`), which has nothing to derive. It still reports an entry with no `runMain` call, and a call whose `globalArgs` or `deps` it cannot read (a spread such as `{ ...base, deps }` counts, since it may carry the other option). The messages for these problems now name `deps` as well as `globalArgs`. A `deps` that is not an object type (`unknown`) extends `Deps` with nothing instead of failing in the generated file.
