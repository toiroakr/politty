---
"politty": minor
"@politty/zod": minor
"@politty/valibot": minor
"@politty/zod-mini": minor
"@politty/loculus": minor
"@politty/standard": minor
---

Check the `args.$deps` type of every subcommand when its parent is defined, and let the content mapper derive `Deps` from `runMain(cli, { deps })`.

A subcommand that needs `$deps` its parent does not declare is now a type error on `subCommands` (`SubCommandNeedsDeps<...>` names both types), instead of an `args.$deps` that is `undefined` at run time. A parent made with plain `defineCommand` declares `Deps`, so a project that gives its subcommands a type with `createDefineCommand<GlobalArgs, AppDeps>()` and keeps a plain root must define the root with the same factory, extend `Deps` with `declare module`, or let the content mapper derive `Deps`. A subcommand from plain `defineCommand`, and a `runCommand<R>(...)` call, still fit any parent.

The content mapper reads `deps` next to `globalArgs`, so commands can use plain `defineCommand` for both. It no longer reports a `runMain` call that sets neither (`runMain(cli)`), which has nothing to derive: it reports an entry with no `runMain` call, and a call whose `globalArgs` or `deps` it cannot read, and the messages name `deps`. A `deps` that is not an object type (`unknown`) extends `Deps` with nothing instead of failing in the generated file.
