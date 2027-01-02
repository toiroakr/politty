# @politty/loculus

## 0.8.4

### Patch Changes

- ce8b6e0: chore(deps): update dependency @inquirer/prompts to v10.0.3

## 0.8.3

### Patch Changes

- 3325e1c: chore(deps): update dependency @inquirer/prompts to v10.0.2

## 0.8.2

### Patch Changes

- 30da291: Fix `cleanup` being skipped when the terminal closes: a second SIGHUP could end the process while the first was being handled, a write failing with `EIO` before SIGHUP arrived ended it with an uncaught error, and a terminal closed after `run` had returned cut `cleanup` and the global `cleanup` short.

  After SIGHUP or such a write error, a command that has not ended within 30 seconds now exits with code 1. `gracefulShutdown: { terminalCloseTimeoutMs }` changes the limit, and `Infinity` removes it. `interruptOn` can be omitted, which means every stop signal.

  Since the previous release, `runMain` stops a command on SIGHUP. With `gracefulShutdown: true`, a SIGHUP that follows another stop signal interrupts it. A command that has to finish releasing something after Ctrl+C even when the terminal is then closed can set `gracefulShutdown: { interruptOn: ["SIGINT", "SIGTERM"] }`.

## 0.8.1

### Patch Changes

- 0babecc: `gracefulShutdown` accepts `{ interruptOn: [...] }`, which names the signals that interrupt a command while it is stopping. With `{ interruptOn: ["SIGINT"] }`, a SIGTERM that follows the first signal no longer cuts the shutdown short.

  `runMain` now handles SIGHUP, which a closing terminal sends, like SIGINT and SIGTERM. The command's `cleanup` and the global `cleanup` run, where the process used to end at once. A command that listens to SIGHUP for something else, such as reloading its configuration, is stopped by it too.

## 0.8.0

### Minor Changes

- 11501b7: TypeScript now reports undeclared argument names in commands that omit a local args schema. Previously, a condition such as `if (args.verbose)` could pass type checking even when the CLI did not define `verbose`.

  If an option comes from `runMain` at runtime, make its type available to the command. For example, use `const defineAppCommand = createDefineCommand<{ verbose: boolean }>()` and define the command with `defineAppCommand`. You can also augment `GlobalArgs` or enable the content mapper on adapters that provide it. For dynamic lookups, narrow the key to a declared option name. Runtime parsing is unchanged.

## 0.7.3

### Patch Changes

- b4801a1: fix(deps): update dependency @inquirer/prompts to v10
- d9b4a25: chore(deps): update dependency @inquirer/prompts to v10.0.1
- 4e15946: Fix `skills add`, `sync`, and `remove` damaging skills that pnpm linked from a dependency. Such a skill is now left as it is with a warning, and `skills list` reports it with the status `pnpm`.

  Fix `skills add` deleting the skill it just installed when `.claude/skills` is a symlink to `.agents/skills`, and leaving a partial install when another tool already occupies `.claude/skills/<name>`.

## 0.7.2

### Patch Changes

- c5232f6: Export `extractGlobalArgs(argv, extractedGlobalFields)`, which reads the global options from a command line without knowing the command, wherever they sit relative to a subcommand name, and ignores everything after `--`. A program that has to read `--json`, `--profile` or `--env-file` before it has resolved the command no longer needs its own argv scanner: it reads short-option bundles whose letters are all global options (`-je .env`), attached values (`-pNAME`) and negation spellings (`--noJson`) as the parser does.

## 0.7.1

### Patch Changes

- f89ece5: chore(deps): update dependency @inquirer/prompts to v8.8.2
- b6ca186: fix(deps): update dependency @inquirer/prompts to v9
- f4af30e: chore(deps): update dependency @types/node to v26.6.12
- ab6330a: Refuse a string or number option that is given no value, and an empty or blank value for a number option, instead of reading them as `true` and `""`.

  `--limit` and `--limit --yes` used to reach a coercing schema as `true`, so `z.coerce.number()` read them as `1`, and `--limit=` was read as `0`: in a CLI where `0` means "no limit", `prune --limit --yes` ran with a limit of 1 and `prune --limit=` ran with none. A command now fails with `Option --limit requires a value.` (exit code 2) before its schema runs. `--limit=` and `--limit=" "` fail for a number, and `--name=` is still the empty string for a string.

  Options whose type can take `true` (a `z.literal(true)` flag, a union with a boolean, `z.any()`) are not affected. In a union, an option is refused only when every member of the union refuses it, so `--limit=` still reaches a member that reads a string. Array options and options declared in `globalArgs` are not checked yet.

  `parseArgv` still returns `true` for such an option and now also lists its name in `missingValues`, which is absent when every value option got a value.

## 0.7.0

### Minor Changes

- 0c9dc00: Count a section placeholder such as `{{politty:command:config:set:examples}}` as placing its command only when the section expands to something. Before, a placeholder for a section the command does not have (no examples, no options, or options that are all global) expanded to nothing yet still satisfied the `targetCommands` check, so the command stayed a row in the Commands table with no section and `generateDoc` and `assertDocMatch` passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs whose only placement of a command is such an empty section now fail. Render the command with a placeholder for a section it has, or leave it out with `ignores` or `politty.exclude`.

  When the unplaced-command error names a command that one template excludes while another template that places its parent does not, it now names both, e.g. `"config set" (excluded in a.md, but still placed by b.md; add politty.exclude there)`.

## 0.6.0

### Minor Changes

- 5fe32ef: Fail `generateDoc` and `assertDocMatch` when `targetCommands` is set and a target or a command under it is rendered by no file or template. Before, splitting a target into section placeholders such as `{{politty:command:config:heading}}` and `{{politty:command:config:subcommands}}` left a subcommand added later with only a row in the Commands table, and both update and check passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs that left such a command out now fail, including a target that only its subcommands' placeholders render, a target `""` whose template renders only some root sections, and a `files` entry with `noExpand`. Render each command with a whole-command placeholder for it or an ancestor, a section placeholder of its own, or a `files` entry; leave it out with `ignores` or with `politty.exclude` in every template that has a placeholder of its parent; or remove it from `targetCommands`.

## 0.5.1

### Patch Changes

- 91cf13c: Make `--help`, `--help-all` and `--help-json` describe subcommands registered as loader functions (`heavy: async () => heavyCommand`).

  Help used to list such a subcommand by name only, with no description, options, or nested subcommands, because it carries no synchronous metadata. `--help` now calls the loader functions of the direct subcommands of the command it shows, and `--help-all` and `--help-json` call them at every level. A loader that throws leaves its subcommand listed by name only. Aliases of a command that a loader function returns are still not listed, since routing cannot resolve them. `generateHelp` and `generateHelpData` stay synchronous and take the loaded commands in the new `loadedSubCommands` option.

## 0.5.0

### Minor Changes

- 053f6a9: Check the `args.$deps` type of every subcommand when its parent is defined, and let the content mapper derive `Deps` from `runMain(cli, { deps })`.

  A subcommand that needs `$deps` its parent does not declare is now a type error on `subCommands` (`SubCommandNeedsDeps<...>` names both types), instead of an `args.$deps` that is `undefined` at run time. A parent made with plain `defineCommand` declares `Deps`, so a project that gives its subcommands a type with `createDefineCommand<GlobalArgs, AppDeps>()` and keeps a plain root must define the root with the same factory, extend `Deps` with `declare module`, or let the content mapper derive `Deps`. A subcommand from plain `defineCommand` needs the `Deps` interface, so it fits a parent whose `args.$deps` type is assignable to `Deps`. `lazy(meta, load)` is checked against both `meta` and the command `load` returns (`LazyCommand` and `lazy()` take the loaded command's type as a second type argument, defaulting to `AnyCommand`), and a loader that returns one of several commands is checked against each. A `runCommand<R>(...)` call still skips the check.

  The content mapper reads `deps` next to `globalArgs`, so commands can use plain `defineCommand` for both. It no longer reports a `runMain` call that sets neither (`runMain(cli)`), which has nothing to derive. It still reports an entry with no `runMain` call, and a call whose `globalArgs` or `deps` it cannot read (a spread such as `{ ...base, deps }` counts, since it may carry the other option). The messages for these problems now name `deps` as well as `globalArgs`. A `deps` that is not an object type (`unknown`) extends `Deps` with nothing instead of failing in the generated file.

### Patch Changes

- 2d23c16: Prefer own case-variant options over inherited properties, and keep dynamic shell completion records intact by omitting unrepresentable values and metadata and normalizing description delimiters.

## 0.4.8

### Patch Changes

- c1153e7: Add the `deps` option to `runMain` and `runCommand`. Every command receives it as `args.$deps` (non-enumerable, like `$agent`), so tests can pass fakes to `runCommand` instead of mocking modules. Type it with the second type argument of `createDefineCommand<GlobalArgs, AppDeps>()` or by extending the `Deps` interface; `runMain` and `runCommand` check `deps` against the `$deps` type of the command they are given. `runCommand` does not take `deps` from a CLI that the Vite plugin recorded, and `assertDocMatch`'s example config takes `deps` for the examples it runs.

## 0.4.7

### Patch Changes

- 802cdc3: chore(deps): update dependency @inquirer/prompts to v8.8.1
- 93eba97: chore(deps): update typescript
- 5c0041d: chore(deps): update typescript

## 0.4.6

### Patch Changes

- 6b6deed: chore(deps): update dependency @inquirer/prompts to v8.8.0

## 0.4.5

### Patch Changes

- ea7dc23: Add `gracefulShutdown` to `defineCommand` for commands that run until stopped, such as dev servers and file watchers. Under `runMain`, the first SIGINT or SIGTERM received while `run` is executing aborts the new `args.$signal` instead of interrupting the command, so `run` can shut down and return: the command then exits with code 0 and `cleanup` receives no error. A second signal interrupts as before. `args.$signal` is also aborted when any other command is interrupted. While an interrupt's own cleanup is running, the command no longer runs `cleanup` a second time when `run` settles, nor starts `setup` or `run` when the signal arrived before them.

## 0.4.4

### Patch Changes

- 9619467: Fix a lone `-` after a value-taking option (`--out -`, `-o -`) not being read as its value. The option became `true` and failed type validation, and a global option such as `--out - sub` never reached the subcommand. `--out=-` and `--out -5` already worked; `--` is still not read as a value.

## 0.4.3

### Patch Changes

- 3b000ef: Export `loadEnvFiles` and `EnvFileNotFoundError`. `loadEnvFiles(globalArgs, { argv? })` loads the files that the `envFile` options of a `globalArgs` schema name on the command line (`argv` defaults to `process.argv.slice(2)`), so a CLI that forwards an unknown subcommand to a plugin can put the variables in the plugin's environment first. It reads no file when help or the version is requested, and a missing required file throws `EnvFileNotFoundError` without applying any file.

## 0.4.2

### Patch Changes

- 6c805c7: chore(deps): update dependency @types/node to v26.6.6
- 79ec66d: chore(deps): update dependency @inquirer/prompts to v8.7.5

## 0.4.1

### Patch Changes

- 541682b: Add `envFile` to `arg()` metadata for global options. The files a marked option names (`envFile: true`, or `"if-exists"` to skip a missing file) are loaded into `process.env` like Node.js `--env-file`, after `--help`/`--version` are recognized and before any `env` fallback is applied. A missing required file fails with a usage error (exit code 2); files given before and after a subcommand are all read, outer first, and the option's value lists all of them, and variables already set in the environment are kept.

## 0.4.0

### Minor Changes

- f4cda35: Add `"prompt"` to `ArgSource`: `$source` now reports `"prompt"` for a value answered by a `prompt` resolver instead of `"default"`, whether the resolver returns the answer or writes it into `rawArgs` in place (in-place answers were previously reported as `"cli"`). Code that checks `$source(name) === "default"` to detect prompted values, or exhaustively matches `ArgSource`, needs updating.
- 4dbc2ea: Reject a field that is declared with the same name in both `globalArgs` and a command's own `args`, even when the two definitions are identical. Previously identical definitions were allowed and a flag typed before the subcommand pre-filled the command's field, but a prompt on such a field asked twice and the second answer overwrote the first.

  Before, this was accepted:

  ```ts
  const output = arg(z.string().default("dist"));
  runMain(defineCommand({ name: "build", args: z.object({ output }) }), {
    globalArgs: z.object({ output }),
  });
  ```

  Now it throws `FieldTypeConflictError` ("can only be declared in one schema"). The error class name is unchanged, but it is now thrown for identical definitions too. Declare the field in only one of the two schemas. A same-named `verbose`/`json` on the built-in skills commands is still handled by passing `globalArgs` to `withSkillCommand`.

### Patch Changes

- e3cceb9: Support synchronous and asynchronous prompt choice resolvers with access to arguments resolved so far and global arguments. Resolve choices only when a select prompt is needed, and report lookup failures or empty results as argument resolution errors.
- 656d739: Use the field metadata (`effect`, `requiredPackages`, nested paths for merging global and command values) of the plain-union option that accepted the args instead of the first option defining the field name. Options are only re-validated when they define a same-named field with different metadata, or when only some options define a field with an `effect` or `requiredPackages`; in those cases, transforms and refinements may run again.
- d460bfc: chore(deps): update dependency @inquirer/prompts to v8.7.4
- 2f22d82: chore(deps): update dependency @types/node to v26

## 0.3.1

### Patch Changes

- 75c31ef: Pass the validated global option values to the global `cleanup` hook as `globalArgs` when a run fails before the global effects have run (an unknown flag, an invalid value, a failed local validation). A `cleanup` that renders the error can now honor a global option such as `--json` without re-reading `process.argv`. Unknown flags are left out, a value that fails its own validation is dropped so the schema's default applies, a value filled in by the `prompt` resolver is kept, and `$source` reports where each value came from; `globalArgs` is `undefined` when a required global value is missing or when `setup` fails.

## 0.3.0

### Minor Changes

- 629342c: Add `unflatten` to receive related options as a nested object. Declare the options with dotted keys (`"config.serverPort"`, or kebab-case and camelCase keys with listed prefixes) and wrap the object schema: each key stays an ordinary option with its own `arg()` metadata, and only the validated value handed to `run` is nested. `effect` and `requiredPackages` now read a field's value at its nested path, and the groups of `globalArgs` and a command's args are merged key by key. `@politty/loculus` re-exports `unflatten` so that politty can find the nested path, and now requires `loculus` `^0.4.0`.

## 0.2.2

### Patch Changes

- 0631dc0: Support loculus 0.3 alongside 0.2.5 and validate bundled CLIs with the matching 0.3 runtime and Rolldown plugin.

## 0.2.1

### Patch Changes

- 3cc227e: Read the value of a value-taking short option attached to it (`-c5`) or combined with other short options (`-ac5`, `-ac 5`), instead of reading every character as a boolean flag. `parseArgv` does this for the options in its new `valueFlags` option.

  Read combined short options that are all global, such as `-vq` or `-n5`, as global options before and after a subcommand. Before, they stopped subcommand detection before a subcommand and were dropped after it. Combined short options that mix global and command options are still read by the command. Dynamic completion reads combined short options the same way.

  Read a negative number after a global option (`-n -5`, `--name -5`, `-vn -5`) as its value, as the command's own options already do. Before, it stopped subcommand detection before a subcommand and left the option without a value after it. Dynamic completion reads it the same way.

## 0.2.0

### Minor Changes

- 4d16b88: Check the options given to a command group run without a subcommand before showing its help or running its `defaultSubCommand`. An invalid global option value, given as a flag or through its environment variable, now exits with 2 instead of printing the help, while a missing required global option still shows it. An unknown flag is rejected by a strict `unknownKeys` mode instead of being ignored. Other modes drop it with a warning (strip) or silently (passthrough) and then run the group as if it was not given, including its `defaultSubCommand`. A group without its own `args` reports flag-like tokens as unknown flags handled by the `globalArgs` schema's mode, instead of as unexpected positional arguments that left it printing nothing. A group never reads the token after an unknown flag as the flag's value: `cli --bogus value` reports `value` as an unknown subcommand like `cli value`, `cli --dry-rn deploy` does not run the `defaultSubCommand`, and `cli --bogus=value` drops the flag with its value.

### Patch Changes

- 5a69178: Stop the `prompt/inquirer` resolver from submitting an argument's help `placeholder` (e.g. `FILE`) as its value when the user presses Enter on an empty text prompt. The placeholder is no longer passed to inquirer as `default`, so empty input gives `""` as with the `prompt/clack` resolver. inquirer has no hint-only option, so the inquirer prompt no longer shows the placeholder.

## 0.1.1

### Patch Changes

- b35de48: Add the Loculus adapter with inferred command types, argument metadata, defaults, environment fallbacks, typed literal choices, discriminated unions, shell completion, help, docs, prompts, agent helpers and CLI entry points.

  Require `loculus ^0.2.4` to preserve scalar discriminator conversion and refinement/transform callbacks in wrapped composites. Support optional build-time optimization with `@loculus/rolldown` 0.2.2 or newer in the 0.2 line, preserving post-bundle execution and generated help, docs and completion.

- 4f7ec00: Support Node.js 22.18.0 and newer with the Loculus adapter and compile its output for that Node.js version. Require loculus ^0.2.5, whose declared Node.js requirement includes Node.js 22.18.0.
