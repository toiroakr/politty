# @politty/standard

## 0.5.4

### Patch Changes

- ce8b6e0: chore(deps): update dependency @inquirer/prompts to v10.0.3

## 0.5.3

### Patch Changes

- 5b8e19a: Declare the content mapper's `.politty` extension in each package, so `contentMappers` entries in `tsconfig.json` no longer need `"extensions": [".politty"]`. Existing entries that list it keep working.
- 3325e1c: chore(deps): update dependency @inquirer/prompts to v10.0.2

## 0.5.2

### Patch Changes

- 30da291: Fix `cleanup` being skipped when the terminal closes: a second SIGHUP could end the process while the first was being handled, a write failing with `EIO` before SIGHUP arrived ended it with an uncaught error, and a terminal closed after `run` had returned cut `cleanup` and the global `cleanup` short.

  After SIGHUP or such a write error, a command that has not ended within 30 seconds now exits with code 1. `gracefulShutdown: { terminalCloseTimeoutMs }` changes the limit, and `Infinity` removes it. `interruptOn` can be omitted, which means every stop signal.

  Since the previous release, `runMain` stops a command on SIGHUP. With `gracefulShutdown: true`, a SIGHUP that follows another stop signal interrupts it. A command that has to finish releasing something after Ctrl+C even when the terminal is then closed can set `gracefulShutdown: { interruptOn: ["SIGINT", "SIGTERM"] }`.

## 0.5.1

### Patch Changes

- 0babecc: `gracefulShutdown` accepts `{ interruptOn: [...] }`, which names the signals that interrupt a command while it is stopping. With `{ interruptOn: ["SIGINT"] }`, a SIGTERM that follows the first signal no longer cuts the shutdown short.

  `runMain` now handles SIGHUP, which a closing terminal sends, like SIGINT and SIGTERM. The command's `cleanup` and the global `cleanup` run, where the process used to end at once. A command that listens to SIGHUP for something else, such as reloading its configuration, is stopped by it too.

## 0.5.0

### Minor Changes

- 11501b7: TypeScript now reports undeclared argument names in commands that omit a local args schema. Previously, a condition such as `if (args.verbose)` could pass type checking even when the CLI did not define `verbose`.

  If an option comes from `runMain` at runtime, make its type available to the command. For example, use `const defineAppCommand = createDefineCommand<{ verbose: boolean }>()` and define the command with `defineAppCommand`. You can also augment `GlobalArgs` or enable the content mapper on adapters that provide it. For dynamic lookups, narrow the key to a declared option name. Runtime parsing is unchanged.

## 0.4.3

### Patch Changes

- b4801a1: fix(deps): update dependency @inquirer/prompts to v10
- d9b4a25: chore(deps): update dependency @inquirer/prompts to v10.0.1
- 4e15946: Fix `skills add`, `sync`, and `remove` damaging skills that pnpm linked from a dependency. Such a skill is now left as it is with a warning, and `skills list` reports it with the status `pnpm`.

  Fix `skills add` deleting the skill it just installed when `.claude/skills` is a symlink to `.agents/skills`, and leaving a partial install when another tool already occupies `.claude/skills/<name>`.

## 0.4.2

### Patch Changes

- c5232f6: Export `extractGlobalArgs(argv, extractedGlobalFields)`, which reads the global options from a command line without knowing the command, wherever they sit relative to a subcommand name, and ignores everything after `--`. A program that has to read `--json`, `--profile` or `--env-file` before it has resolved the command no longer needs its own argv scanner: it reads short-option bundles whose letters are all global options (`-je .env`), attached values (`-pNAME`) and negation spellings (`--noJson`) as the parser does.

## 0.4.1

### Patch Changes

- f89ece5: chore(deps): update dependency @inquirer/prompts to v8.8.2
- b6ca186: fix(deps): update dependency @inquirer/prompts to v9
- f4af30e: chore(deps): update dependency @types/node to v26.6.12
- ab6330a: Refuse a string or number option that is given no value, and an empty or blank value for a number option, instead of reading them as `true` and `""`.

  `--limit` and `--limit --yes` used to reach a coercing schema as `true`, so `z.coerce.number()` read them as `1`, and `--limit=` was read as `0`: in a CLI where `0` means "no limit", `prune --limit --yes` ran with a limit of 1 and `prune --limit=` ran with none. A command now fails with `Option --limit requires a value.` (exit code 2) before its schema runs. `--limit=` and `--limit=" "` fail for a number, and `--name=` is still the empty string for a string.

  Options whose type can take `true` (a `z.literal(true)` flag, a union with a boolean, `z.any()`) are not affected. In a union, an option is refused only when every member of the union refuses it, so `--limit=` still reaches a member that reads a string. Array options and options declared in `globalArgs` are not checked yet.

  `parseArgv` still returns `true` for such an option and now also lists its name in `missingValues`, which is absent when every value option got a value.

## 0.4.0

### Minor Changes

- 0c9dc00: Count a section placeholder such as `{{politty:command:config:set:examples}}` as placing its command only when the section expands to something. Before, a placeholder for a section the command does not have (no examples, no options, or options that are all global) expanded to nothing yet still satisfied the `targetCommands` check, so the command stayed a row in the Commands table with no section and `generateDoc` and `assertDocMatch` passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs whose only placement of a command is such an empty section now fail. Render the command with a placeholder for a section it has, or leave it out with `ignores` or `politty.exclude`.

  When the unplaced-command error names a command that one template excludes while another template that places its parent does not, it now names both, e.g. `"config set" (excluded in a.md, but still placed by b.md; add politty.exclude there)`.

## 0.3.0

### Minor Changes

- 5fe32ef: Fail `generateDoc` and `assertDocMatch` when `targetCommands` is set and a target or a command under it is rendered by no file or template. Before, splitting a target into section placeholders such as `{{politty:command:config:heading}}` and `{{politty:command:config:subcommands}}` left a subcommand added later with only a row in the Commands table, and both update and check passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs that left such a command out now fail, including a target that only its subcommands' placeholders render, a target `""` whose template renders only some root sections, and a `files` entry with `noExpand`. Render each command with a whole-command placeholder for it or an ancestor, a section placeholder of its own, or a `files` entry; leave it out with `ignores` or with `politty.exclude` in every template that has a placeholder of its parent; or remove it from `targetCommands`.

## 0.2.1

### Patch Changes

- 91cf13c: Make `--help`, `--help-all` and `--help-json` describe subcommands registered as loader functions (`heavy: async () => heavyCommand`).

  Help used to list such a subcommand by name only, with no description, options, or nested subcommands, because it carries no synchronous metadata. `--help` now calls the loader functions of the direct subcommands of the command it shows, and `--help-all` and `--help-json` call them at every level. A loader that throws leaves its subcommand listed by name only. Aliases of a command that a loader function returns are still not listed, since routing cannot resolve them. `generateHelp` and `generateHelpData` stay synchronous and take the loaded commands in the new `loadedSubCommands` option.

## 0.2.0

### Minor Changes

- 053f6a9: Check the `args.$deps` type of every subcommand when its parent is defined, and let the content mapper derive `Deps` from `runMain(cli, { deps })`.

  A subcommand that needs `$deps` its parent does not declare is now a type error on `subCommands` (`SubCommandNeedsDeps<...>` names both types), instead of an `args.$deps` that is `undefined` at run time. A parent made with plain `defineCommand` declares `Deps`, so a project that gives its subcommands a type with `createDefineCommand<GlobalArgs, AppDeps>()` and keeps a plain root must define the root with the same factory, extend `Deps` with `declare module`, or let the content mapper derive `Deps`. A subcommand from plain `defineCommand` needs the `Deps` interface, so it fits a parent whose `args.$deps` type is assignable to `Deps`. `lazy(meta, load)` is checked against both `meta` and the command `load` returns (`LazyCommand` and `lazy()` take the loaded command's type as a second type argument, defaulting to `AnyCommand`), and a loader that returns one of several commands is checked against each. A `runCommand<R>(...)` call still skips the check.

  The content mapper reads `deps` next to `globalArgs`, so commands can use plain `defineCommand` for both. It no longer reports a `runMain` call that sets neither (`runMain(cli)`), which has nothing to derive. It still reports an entry with no `runMain` call, and a call whose `globalArgs` or `deps` it cannot read (a spread such as `{ ...base, deps }` counts, since it may carry the other option). The messages for these problems now name `deps` as well as `globalArgs`. A `deps` that is not an object type (`unknown`) extends `Deps` with nothing instead of failing in the generated file.

### Patch Changes

- 2d23c16: Prefer own case-variant options over inherited properties, and keep dynamic shell completion records intact by omitting unrepresentable values and metadata and normalizing description delimiters.

## 0.1.2

### Patch Changes

- c1153e7: Add the `deps` option to `runMain` and `runCommand`. Every command receives it as `args.$deps` (non-enumerable, like `$agent`), so tests can pass fakes to `runCommand` instead of mocking modules. Type it with the second type argument of `createDefineCommand<GlobalArgs, AppDeps>()` or by extending the `Deps` interface; `runMain` and `runCommand` check `deps` against the `$deps` type of the command they are given. `runCommand` does not take `deps` from a CLI that the Vite plugin recorded, and `assertDocMatch`'s example config takes `deps` for the examples it runs.

## 0.1.1

### Patch Changes

- 802cdc3: chore(deps): update dependency @inquirer/prompts to v8.8.1
- 93eba97: chore(deps): update typescript
- 5c0041d: chore(deps): update typescript
