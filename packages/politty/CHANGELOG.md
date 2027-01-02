# politty

## 0.21.4

### Patch Changes

- ce8b6e0: chore(deps): update dependency @inquirer/prompts to v10.0.3
- Updated dependencies [ce8b6e0]
  - @politty/zod@0.11.4

## 0.21.3

### Patch Changes

- 5b8e19a: Declare the content mapper's `.politty` extension in each package, so `contentMappers` entries in `tsconfig.json` no longer need `"extensions": [".politty"]`. Existing entries that list it keep working.
- 3325e1c: chore(deps): update dependency @inquirer/prompts to v10.0.2
- Updated dependencies [5b8e19a]
- Updated dependencies [3325e1c]
  - @politty/zod@0.11.3

## 0.21.2

### Patch Changes

- 30da291: Fix `cleanup` being skipped when the terminal closes: a second SIGHUP could end the process while the first was being handled, a write failing with `EIO` before SIGHUP arrived ended it with an uncaught error, and a terminal closed after `run` had returned cut `cleanup` and the global `cleanup` short.

  After SIGHUP or such a write error, a command that has not ended within 30 seconds now exits with code 1. `gracefulShutdown: { terminalCloseTimeoutMs }` changes the limit, and `Infinity` removes it. `interruptOn` can be omitted, which means every stop signal.

  Since the previous release, `runMain` stops a command on SIGHUP. With `gracefulShutdown: true`, a SIGHUP that follows another stop signal interrupts it. A command that has to finish releasing something after Ctrl+C even when the terminal is then closed can set `gracefulShutdown: { interruptOn: ["SIGINT", "SIGTERM"] }`.

- Updated dependencies [30da291]
  - @politty/zod@0.11.2

## 0.21.1

### Patch Changes

- 0babecc: `gracefulShutdown` accepts `{ interruptOn: [...] }`, which names the signals that interrupt a command while it is stopping. With `{ interruptOn: ["SIGINT"] }`, a SIGTERM that follows the first signal no longer cuts the shutdown short.

  `runMain` now handles SIGHUP, which a closing terminal sends, like SIGINT and SIGTERM. The command's `cleanup` and the global `cleanup` run, where the process used to end at once. A command that listens to SIGHUP for something else, such as reloading its configuration, is stopped by it too.

- Updated dependencies [0babecc]
  - @politty/zod@0.11.1

## 0.21.0

### Minor Changes

- 11501b7: TypeScript now reports undeclared argument names in commands that omit a local args schema. Previously, a condition such as `if (args.verbose)` could pass type checking even when the CLI did not define `verbose`.

  If an option comes from `runMain` at runtime, make its type available to the command. For example, use `const defineAppCommand = createDefineCommand<{ verbose: boolean }>()` and define the command with `defineAppCommand`. You can also augment `GlobalArgs` or enable the content mapper on adapters that provide it. For dynamic lookups, narrow the key to a declared option name. Runtime parsing is unchanged.

### Patch Changes

- Updated dependencies [11501b7]
  - @politty/zod@0.11.0

## 0.20.3

### Patch Changes

- b4801a1: fix(deps): update dependency @inquirer/prompts to v10
- d9b4a25: chore(deps): update dependency @inquirer/prompts to v10.0.1
- 4e15946: Fix `skills add`, `sync`, and `remove` damaging skills that pnpm linked from a dependency. Such a skill is now left as it is with a warning, and `skills list` reports it with the status `pnpm`.

  Fix `skills add` deleting the skill it just installed when `.claude/skills` is a symlink to `.agents/skills`, and leaving a partial install when another tool already occupies `.claude/skills/<name>`.

- Updated dependencies [b4801a1]
- Updated dependencies [d9b4a25]
- Updated dependencies [4e15946]
  - @politty/zod@0.10.3

## 0.20.2

### Patch Changes

- c5232f6: Export `extractGlobalArgs(argv, extractedGlobalFields)`, which reads the global options from a command line without knowing the command, wherever they sit relative to a subcommand name, and ignores everything after `--`. A program that has to read `--json`, `--profile` or `--env-file` before it has resolved the command no longer needs its own argv scanner: it reads short-option bundles whose letters are all global options (`-je .env`), attached values (`-pNAME`) and negation spellings (`--noJson`) as the parser does.
- Updated dependencies [c5232f6]
  - @politty/zod@0.10.2

## 0.20.1

### Patch Changes

- f89ece5: chore(deps): update dependency @inquirer/prompts to v8.8.2
- b6ca186: fix(deps): update dependency @inquirer/prompts to v9
- f4af30e: chore(deps): update dependency @types/node to v26.6.12
- ab6330a: Refuse a string or number option that is given no value, and an empty or blank value for a number option, instead of reading them as `true` and `""`.

  `--limit` and `--limit --yes` used to reach a coercing schema as `true`, so `z.coerce.number()` read them as `1`, and `--limit=` was read as `0`: in a CLI where `0` means "no limit", `prune --limit --yes` ran with a limit of 1 and `prune --limit=` ran with none. A command now fails with `Option --limit requires a value.` (exit code 2) before its schema runs. `--limit=` and `--limit=" "` fail for a number, and `--name=` is still the empty string for a string.

  Options whose type can take `true` (a `z.literal(true)` flag, a union with a boolean, `z.any()`) are not affected. In a union, an option is refused only when every member of the union refuses it, so `--limit=` still reaches a member that reads a string. Array options and options declared in `globalArgs` are not checked yet.

  `parseArgv` still returns `true` for such an option and now also lists its name in `missingValues`, which is absent when every value option got a value.

- Updated dependencies [f89ece5]
- Updated dependencies [b6ca186]
- Updated dependencies [f4af30e]
- Updated dependencies [ab6330a]
  - @politty/zod@0.10.1

## 0.20.0

### Minor Changes

- 0c9dc00: Count a section placeholder such as `{{politty:command:config:set:examples}}` as placing its command only when the section expands to something. Before, a placeholder for a section the command does not have (no examples, no options, or options that are all global) expanded to nothing yet still satisfied the `targetCommands` check, so the command stayed a row in the Commands table with no section and `generateDoc` and `assertDocMatch` passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs whose only placement of a command is such an empty section now fail. Render the command with a placeholder for a section it has, or leave it out with `ignores` or `politty.exclude`.

  When the unplaced-command error names a command that one template excludes while another template that places its parent does not, it now names both, e.g. `"config set" (excluded in a.md, but still placed by b.md; add politty.exclude there)`.

### Patch Changes

- Updated dependencies [0c9dc00]
  - @politty/zod@0.10.0

## 0.19.0

### Minor Changes

- 5fe32ef: Fail `generateDoc` and `assertDocMatch` when `targetCommands` is set and a target or a command under it is rendered by no file or template. Before, splitting a target into section placeholders such as `{{politty:command:config:heading}}` and `{{politty:command:config:subcommands}}` left a subcommand added later with only a row in the Commands table, and both update and check passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs that left such a command out now fail, including a target that only its subcommands' placeholders render, a target `""` whose template renders only some root sections, and a `files` entry with `noExpand`. Render each command with a whole-command placeholder for it or an ancestor, a section placeholder of its own, or a `files` entry; leave it out with `ignores` or with `politty.exclude` in every template that has a placeholder of its parent; or remove it from `targetCommands`.

### Patch Changes

- Updated dependencies [5fe32ef]
  - @politty/zod@0.9.0

## 0.18.1

### Patch Changes

- 91cf13c: Make `--help`, `--help-all` and `--help-json` describe subcommands registered as loader functions (`heavy: async () => heavyCommand`).

  Help used to list such a subcommand by name only, with no description, options, or nested subcommands, because it carries no synchronous metadata. `--help` now calls the loader functions of the direct subcommands of the command it shows, and `--help-all` and `--help-json` call them at every level. A loader that throws leaves its subcommand listed by name only. Aliases of a command that a loader function returns are still not listed, since routing cannot resolve them. `generateHelp` and `generateHelpData` stay synchronous and take the loaded commands in the new `loadedSubCommands` option.

- Updated dependencies [91cf13c]
  - @politty/zod@0.8.1

## 0.18.0

### Minor Changes

- 053f6a9: Check the `args.$deps` type of every subcommand when its parent is defined, and let the content mapper derive `Deps` from `runMain(cli, { deps })`.

  A subcommand that needs `$deps` its parent does not declare is now a type error on `subCommands` (`SubCommandNeedsDeps<...>` names both types), instead of an `args.$deps` that is `undefined` at run time. A parent made with plain `defineCommand` declares `Deps`, so a project that gives its subcommands a type with `createDefineCommand<GlobalArgs, AppDeps>()` and keeps a plain root must define the root with the same factory, extend `Deps` with `declare module`, or let the content mapper derive `Deps`. A subcommand from plain `defineCommand` needs the `Deps` interface, so it fits a parent whose `args.$deps` type is assignable to `Deps`. `lazy(meta, load)` is checked against both `meta` and the command `load` returns (`LazyCommand` and `lazy()` take the loaded command's type as a second type argument, defaulting to `AnyCommand`), and a loader that returns one of several commands is checked against each. A `runCommand<R>(...)` call still skips the check.

  The content mapper reads `deps` next to `globalArgs`, so commands can use plain `defineCommand` for both. It no longer reports a `runMain` call that sets neither (`runMain(cli)`), which has nothing to derive. It still reports an entry with no `runMain` call, and a call whose `globalArgs` or `deps` it cannot read (a spread such as `{ ...base, deps }` counts, since it may carry the other option). The messages for these problems now name `deps` as well as `globalArgs`. A `deps` that is not an object type (`unknown`) extends `Deps` with nothing instead of failing in the generated file.

### Patch Changes

- 2d23c16: Prefer own case-variant options over inherited properties, and keep dynamic shell completion records intact by omitting unrepresentable values and metadata and normalizing description delimiters.
- Updated dependencies [2d23c16]
- Updated dependencies [053f6a9]
  - @politty/zod@0.8.0

## 0.17.10

### Patch Changes

- c1153e7: Add the `deps` option to `runMain` and `runCommand`. Every command receives it as `args.$deps` (non-enumerable, like `$agent`), so tests can pass fakes to `runCommand` instead of mocking modules. Type it with the second type argument of `createDefineCommand<GlobalArgs, AppDeps>()` or by extending the `Deps` interface; `runMain` and `runCommand` check `deps` against the `$deps` type of the command they are given. `runCommand` does not take `deps` from a CLI that the Vite plugin recorded, and `assertDocMatch`'s example config takes `deps` for the examples it runs.
- Updated dependencies [c1153e7]
  - @politty/zod@0.7.10

## 0.17.9

### Patch Changes

- 802cdc3: chore(deps): update dependency @inquirer/prompts to v8.8.1
- 93eba97: chore(deps): update typescript
- 5c0041d: chore(deps): update typescript
- Updated dependencies [802cdc3]
- Updated dependencies [93eba97]
- Updated dependencies [5c0041d]
  - @politty/zod@0.7.9

## 0.17.8

### Patch Changes

- 698d52f: Make the Vite plugin throw an error that names both entries when `politty()` is registered with two different entries in one Vitest project (also across the `vite` subpaths of different politty packages), or when the tsconfig lists politty content mappers with different `entry` options. The plugin used to keep one entry and ignore the other without a message. Use one tsconfig and one `test.projects` item per CLI.
- Updated dependencies [698d52f]
  - @politty/zod@0.7.8

## 0.17.7

### Patch Changes

- f422a25: Add a Vite plugin for Vitest (`politty/vite`, also `@politty/zod/vite`, `@politty/valibot/vite` and `@politty/zod-mini/vite`) so a command, the root or any subcommand, can be tested on its own with the global args, `setup` and `cleanup` of the real CLI. Enable it with `plugins: [politty({ tsconfig: "./tsconfig.json" })]` in `vitest.config.ts`. It loads the entry named by the `entry` option of the plugin, or by the `entry` option of the politty content mapper in the tsconfig when the plugin has none, in a `beforeAll` hook of each test file, with `runMain` recording its command and options instead of running. The hook runs after the test file is evaluated, so the `vi.mock` calls of the test file apply to the modules that the entry imports. `runCommand(command, argv)` then finds the command in the recorded tree, runs it through its real path, and applies the recorded `globalArgs`, `setup` and `cleanup` unless the test passes its own, so renaming or moving the command does not change the test.
- Updated dependencies [f422a25]
  - @politty/zod@0.7.7

## 0.17.6

### Patch Changes

- 6b6deed: chore(deps): update dependency @inquirer/prompts to v8.8.0
- Updated dependencies [6b6deed]
  - @politty/zod@0.7.6

## 0.17.5

### Patch Changes

- ea7dc23: Add `gracefulShutdown` to `defineCommand` for commands that run until stopped, such as dev servers and file watchers. Under `runMain`, the first SIGINT or SIGTERM received while `run` is executing aborts the new `args.$signal` instead of interrupting the command, so `run` can shut down and return: the command then exits with code 0 and `cleanup` receives no error. A second signal interrupts as before. `args.$signal` is also aborted when any other command is interrupted. While an interrupt's own cleanup is running, the command no longer runs `cleanup` a second time when `run` settles, nor starts `setup` or `run` when the signal arrived before them.
- Updated dependencies [ea7dc23]
  - @politty/zod@0.7.5

## 0.17.4

### Patch Changes

- 028f127: Ship a TypeScript 7.1 content mapper that types `GlobalArgs` from the `globalArgs` schema passed to `runMain`, so commands defined with plain `defineCommand` see the global options without `createDefineCommand` or a hand-written `declare module`. Enable it with `"contentMappers": [{ "package": "politty", "extensions": [".politty"], "options": { "entry": "<module that calls runMain>" } }]` in `tsconfig.json` and type-check with `tsc --runExternalCode` (TypeScript 7.1+) or `tsrs --runExternalCode`. The mapper reads the entry with the JavaScript API of the `typescript` or `tsrs` package installed in the project; the `compiler` option picks one.
- 9619467: Fix a lone `-` after a value-taking option (`--out -`, `-o -`) not being read as its value. The option became `true` and failed type validation, and a global option such as `--out - sub` never reached the subcommand. `--out=-` and `--out -5` already worked; `--` is still not read as a value.
- Updated dependencies [028f127]
- Updated dependencies [9619467]
  - @politty/zod@0.7.4

## 0.17.3

### Patch Changes

- 3b000ef: Export `loadEnvFiles` and `EnvFileNotFoundError`. `loadEnvFiles(globalArgs, { argv? })` loads the files that the `envFile` options of a `globalArgs` schema name on the command line (`argv` defaults to `process.argv.slice(2)`), so a CLI that forwards an unknown subcommand to a plugin can put the variables in the plugin's environment first. It reads no file when help or the version is requested, and a missing required file throws `EnvFileNotFoundError` without applying any file.
- Updated dependencies [3b000ef]
  - @politty/zod@0.7.3

## 0.17.2

### Patch Changes

- 6c805c7: chore(deps): update dependency @types/node to v26.6.6
- 79ec66d: chore(deps): update dependency @inquirer/prompts to v8.7.5
- Updated dependencies [6c805c7]
- Updated dependencies [79ec66d]
  - @politty/zod@0.7.2

## 0.17.1

### Patch Changes

- 541682b: Add `envFile` to `arg()` metadata for global options. The files a marked option names (`envFile: true`, or `"if-exists"` to skip a missing file) are loaded into `process.env` like Node.js `--env-file`, after `--help`/`--version` are recognized and before any `env` fallback is applied. A missing required file fails with a usage error (exit code 2); files given before and after a subcommand are all read, outer first, and the option's value lists all of them, and variables already set in the environment are kept.
- Updated dependencies [541682b]
  - @politty/zod@0.7.1

## 0.17.0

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
- Updated dependencies [e3cceb9]
- Updated dependencies [656d739]
- Updated dependencies [f4cda35]
- Updated dependencies [4dbc2ea]
- Updated dependencies [d460bfc]
- Updated dependencies [2f22d82]
  - @politty/zod@0.7.0

## 0.16.3

### Patch Changes

- 75c31ef: Pass the validated global option values to the global `cleanup` hook as `globalArgs` when a run fails before the global effects have run (an unknown flag, an invalid value, a failed local validation). A `cleanup` that renders the error can now honor a global option such as `--json` without re-reading `process.argv`. Unknown flags are left out, a value that fails its own validation is dropped so the schema's default applies, a value filled in by the `prompt` resolver is kept, and `$source` reports where each value came from; `globalArgs` is `undefined` when a required global value is missing or when `setup` fails.
- Updated dependencies [75c31ef]
  - @politty/zod@0.6.3

## 0.16.2

### Patch Changes

- 629342c: Add `unflatten` to receive related options as a nested object. Declare the options with dotted keys (`"config.serverPort"`, or kebab-case and camelCase keys with listed prefixes) and wrap the object schema: each key stays an ordinary option with its own `arg()` metadata, and only the validated value handed to `run` is nested. `effect` and `requiredPackages` now read a field's value at its nested path, and the groups of `globalArgs` and a command's args are merged key by key. `@politty/loculus` re-exports `unflatten` so that politty can find the nested path, and now requires `loculus` `^0.4.0`.
- Updated dependencies [629342c]
  - @politty/zod@0.6.2

## 0.16.1

### Patch Changes

- 3cc227e: Read the value of a value-taking short option attached to it (`-c5`) or combined with other short options (`-ac5`, `-ac 5`), instead of reading every character as a boolean flag. `parseArgv` does this for the options in its new `valueFlags` option.

  Read combined short options that are all global, such as `-vq` or `-n5`, as global options before and after a subcommand. Before, they stopped subcommand detection before a subcommand and were dropped after it. Combined short options that mix global and command options are still read by the command. Dynamic completion reads combined short options the same way.

  Read a negative number after a global option (`-n -5`, `--name -5`, `-vn -5`) as its value, as the command's own options already do. Before, it stopped subcommand detection before a subcommand and left the option without a value after it. Dynamic completion reads it the same way.

- Updated dependencies [3cc227e]
  - @politty/zod@0.6.1

## 0.16.0

### Minor Changes

- 4d16b88: Check the options given to a command group run without a subcommand before showing its help or running its `defaultSubCommand`. An invalid global option value, given as a flag or through its environment variable, now exits with 2 instead of printing the help, while a missing required global option still shows it. An unknown flag is rejected by a strict `unknownKeys` mode instead of being ignored. Other modes drop it with a warning (strip) or silently (passthrough) and then run the group as if it was not given, including its `defaultSubCommand`. A group without its own `args` reports flag-like tokens as unknown flags handled by the `globalArgs` schema's mode, instead of as unexpected positional arguments that left it printing nothing. A group never reads the token after an unknown flag as the flag's value: `cli --bogus value` reports `value` as an unknown subcommand like `cli value`, `cli --dry-rn deploy` does not run the `defaultSubCommand`, and `cli --bogus=value` drops the flag with its value.

### Patch Changes

- 5a69178: Stop the `prompt/inquirer` resolver from submitting an argument's help `placeholder` (e.g. `FILE`) as its value when the user presses Enter on an empty text prompt. The placeholder is no longer passed to inquirer as `default`, so empty input gives `""` as with the `prompt/clack` resolver. inquirer has no hint-only option, so the inquirer prompt no longer shows the placeholder.
- Updated dependencies [4d16b88]
- Updated dependencies [5a69178]
  - @politty/zod@0.6.0

## 0.15.2

### Patch Changes

- d807ec7: Fix argument parsing and dynamic completion for discriminated unions nested inside ordinary unions. Retain compatible sibling branches and preserve named/positional argument roles and aliases when combining completion layouts.

  Use shared discriminator selection when prompting for missing arguments.

- Updated dependencies [d807ec7]
  - @politty/zod@0.5.2

## 0.15.1

### Patch Changes

- a5699d5: Support optional external packages with `requiredPackages` declarations, argument-dependent activation (including boolean-option and discriminator metadata), installation guidance in help, and deferred loading from the consuming project. Automatically detect npm, pnpm, Yarn, or Bun to generate installation guidance when no explicit command is supplied. Preserve transitive dependency and initialization errors.
- Updated dependencies [a5699d5]
  - @politty/zod@0.5.1

## 0.15.0

### Minor Changes

- 11225cc: Exit with code 2 instead of 1 when the command line is invalid: an unknown flag or subcommand, an unexpected positional argument, or arguments that fail validation. `runMain` exits with it and `runCommand` reports it as `exitCode`, so scripts and agents can tell a mistyped invocation from a command that failed while running, which still exits with 1. Code that checks for exit code 1 after an invalid command line needs to accept 2.

### Patch Changes

- Updated dependencies [11225cc]
  - @politty/zod@0.5.0

## 0.14.3

### Patch Changes

- df72c50: Treat an argument that accepts only boolean values as a boolean flag: `z.literal(true)`, `z.literal(false)`, `z.literal([true, false])`, a union of those or of `z.boolean()` with them, and their valibot counterparts. They previously had an unknown type, so a union option that defines such a flag no longer matched `--flag` given without a value and failed with `Arguments match none of the accepted forms.`, `--flag=false` was not read as `false`, and help and generated docs showed the flag as `--flag <FLAG>`.
- Updated dependencies [df72c50]
  - @politty/zod@0.4.3

## 0.14.2

### Patch Changes

- 4bd43b9: Detect AI coding agents (Claude Code, Codex, Cursor, Gemini CLI, ...) following the vercel/detect-agent spec. Adds `detectAgent()` on a new `agent` subpath, a `runMain`/`runCommand` `agentHelp` option that prepends agent-only guidance to `--help` (and adds it to `--help-json`), `args.$agent` in `run`/`setup`/`cleanup`, and `agent` in the global `setup`/`cleanup` contexts. Set `POLITTY_NO_AGENT=1` to opt out.
- Updated dependencies [4bd43b9]
  - @politty/zod@0.4.2

## 0.14.1

### Patch Changes

- 1b39c2c: List the built-in `--help` / `--help-all` / `--help-json` / `--version` options after the command's own options in the text `--help` output
- Updated dependencies [1b39c2c]
  - @politty/zod@0.4.1

## 0.14.0

### Minor Changes

- 0e16d6d: Stop accepting a positional argument as a long option. Previously `--name=dev` or `--name dev` silently filled a positional `name` (also through its kebab-case form, such as `--output-file` for `outputFile`); it is now reported as an unknown flag, which fails under a strict schema and warns under the default strip mode, and the positional stays unset.
- 99dc9e6: Read and show union arguments with the definition of the variant that applies. When variants of a discriminated union or union define the same argument differently (a positional in one, an option or a named positional in another), argv is now read with the variant the discriminator selects, or for a union with the first option whose definitions fit the tokens, instead of the first variant's definition. A union whose options all fail to fit now fails with `Arguments match none of the accepted forms. See --help for the accepted forms.` instead of the validator's generic union error; with a `prompt` resolver, a union option the tokens fit apart from missing required arguments is still selected when it is the only one, so the resolver can fill them. A discriminated union fails with the same error when its discriminator is given in a role only another variant uses. `--target` is accepted only by variants that define it as an option, and a positional token is no longer assigned to an argument the selected variant defines as an option. Help, `--help-json`, and generated docs list such an argument under each variant with that variant's role; shell completion offers `--target` when any variant accepts it, and dynamic completion follows the selected variant.

### Patch Changes

- a81bd6a: Add `positional: { named: true }` to accept a positional argument as a long option too, such as `--name=-dev` for a value that starts with `-`. Help and generated docs list it once under arguments as `<name>, --name <NAME>`, shell completion also offers `--name`, and when it is given as a long option the next positional token fills the next positional argument.
- Updated dependencies [a81bd6a]
- Updated dependencies [0e16d6d]
- Updated dependencies [99dc9e6]
  - @politty/zod@0.4.0

## 0.13.1

### Patch Changes

- 70e40ab: Show positional arguments and their descriptions in an `Arguments:` section of the text `--help` output, grouping union-variant-specific positionals under the same labels as options
- 3a2542c: chore(deps): update dependency @types/node to v25.9.7
- Updated dependencies [70e40ab]
- Updated dependencies [32163de]
- Updated dependencies [3a2542c]
  - @politty/zod@0.3.1

## 0.13.0

### Minor Changes

- 33f8783: **Breaking change:** A field's `cliName` (its kebab-case name) or any long alias (`alias`/`hiddenAlias` entries longer than one character) can no longer be `help`, `help-all`, `help-json`, or `version`. These long flags are always intercepted by `parseArgs`/`scanForSubcommand` before schema parsing, regardless of which field produced the name, so an unguarded collision silently made that field unreachable. For a command's own `args` schema: `parseArgs()` now throws a `ReservedAliasError` for this collision; `runCommand()` catches it into `{ success: false, error }` instead of throwing; `runMain()` reports it and exits with a non-zero code instead of returning at all; and the explicit `validateCommand()` collects it into `{ valid: false, errors }` without throwing. For a `globalArgs` schema, `runCommand()`/`runMain()` validate it before entering the try/catch (or exit path) that produces those results, so a collision there becomes a rejected promise from `runCommand()`/`runMain()` itself instead (both are `async`, so the throw surfaces as promise rejection, not a synchronous throw at the call site). Unlike the existing reservation of the short aliases `-h`/`-H`, this has no `overrideBuiltinAlias: true` opt-in: the long flag is always resolved as the built-in before any field is consulted, so an override would only suppress the error without making the field reachable. Rename the colliding field or alias instead.

### Patch Changes

- ae9179c: Added a `--help-json` flag and a `generateHelpData(command, options?)` function that produce a structured, JSON-serializable representation of a command's help (name, description, positionals, options, discriminated-union/union variants, global options, examples, notes, and the full recursive subcommand tree — except legacy subcommands registered without `lazy()`, which appear only as `{ name, unresolved: true }` since no synchronous metadata is available for them), for tools that want to consume a CLI's help programmatically instead of parsing the formatted `--help` text. `extractFields`/`generateDoc` already exposed command metadata, but neither produced a JSON-safe DTO (both carry schema objects and callbacks that don't survive `JSON.stringify`) nor resolved the whole subcommand tree in one call.
- Updated dependencies [ae9179c]
- Updated dependencies [33f8783]
  - @politty/zod@0.3.0

## 0.12.6

### Patch Changes

- 6df1552: Fix the docs/help usage line rendering `<command>` (required) instead of `[command]` (optional) for a command group that has `defaultSubCommand` set but no `run`. `renderUsage()` (docs generator) and `renderUsageLine()` (CLI `--help`) both decided between `[command]` and `<command>` based solely on `command.run`, so a group that dispatches to its `defaultSubCommand` when invoked bare was documented as requiring an explicit subcommand even though it isn't. Both now also treat `defaultSubCommand` as "invocable without an explicit subcommand".
- Updated dependencies [6df1552]
  - @politty/zod@0.2.5

## 0.12.5

### Patch Changes

- debe564: Fix `args.$source(name)` being unavailable inside a global arg's `effect` when the invoked command declares args of its own. Previously `$source` was attached to the global args only on the branch for commands without their own schema, so the same global effect saw `$source` as `undefined` or `"cli"` depending purely on the shape of the command it ran under. This made `$source` unusable for global flags that need to tell an explicit CLI token apart from a schema default — notably boolean flags, whose parsed value cannot answer that on its own. `EffectContext["args"]` is typed accordingly, so `effect` callbacks can call `$source` without a cast.
- 5338d36: Fix the build and typecheck failing against `rolldown-plugin-dts` 0.28.5, which repurposed the DTS plugin's `tsgo` option from a boolean switch into a `TsgoOptions` object. Every package's `tsdown.config.ts` still passed `dts: { tsgo: true }` and now selects the tsgo generator through `dts: { generator: "tsgo" }` instead.

## 0.12.4

### Patch Changes

- 1e69ff0: Add a `defaultSubCommand` option to `defineCommand` for command groups that have `subCommands` but no `run`. When set to the name of a registered subcommand (checked at compile time — an unknown key is a type error), invoking the group with no subcommand specified runs that subcommand instead of showing help, correctly inheriting the parent's `globalArgs` values and `precedingArgs` (unlike a hand-rolled `runCommand(defaultCmd, [])` call, which would discard them). This exists for CLI plugin dispatch: `onUnknownSubcommand` skips any command that defines `run` (its first positional is a real argument, not a plugin target) — `defaultSubCommand` lets a group fall back to a runnable subcommand without exempting itself from plugin dispatch. Defining both `run` and `defaultSubCommand` on the same command, or pointing `defaultSubCommand` at a name that isn't a `subCommands` key, is now a validation error (`validateCommand()`, and a new throwing `validateDefaultSubCommand()`).
- Updated dependencies [1e69ff0]
  - @politty/zod@0.2.4

## 0.12.3

### Patch Changes

- 60f0d00: chore(deps): update pnpm to v12
- Updated dependencies [60f0d00]
  - @politty/zod@0.2.3

## 0.12.2

### Patch Changes

- 783dcc9: Boolean-typed fields now accept the same literal set as Go's `strconv.ParseBool` (`1`/`t`/`T`/`TRUE`/`true`/`True` for true, `0`/`f`/`F`/`FALSE`/`false`/`False` for false) for both `--flag=value` CLI syntax and `env` fallbacks, matching the convention used by Docker, kubectl, Terraform, and GitHub Actions' `RUNNER_DEBUG`. Previously `env` fallbacks applied no coercion at all (a boolean field reading `env: "RUNNER_DEBUG"` would receive the raw string `"1"` and fail validation), and `--flag=value` only recognized `"true"`/`"false"`. Values outside this set are still passed through unchanged so validation reports the invalid input instead of silently guessing.
- Updated dependencies [783dcc9]
  - @politty/zod@0.2.2

## 0.12.1

### Patch Changes

- f01148c: Fix `createLogCollector` (used by `executeExamples`/`assertDocMatch`) to also capture output written directly via `process.stdout.write` / `process.stderr.write`, not just `console.*` calls. Previously, a command that printed its primary output with `process.stdout.write` instead of `console.log` was invisible to `examples` verification — that output passed straight through to the real stdout and never showed up in the captured logs.
- Updated dependencies [f01148c]
  - @politty/zod@0.2.1

## 0.12.0

### Minor Changes

- 53fdf95: Shrink the package entry point by no longer statically bundling the shell-completion generators (bash/zsh/fish, the dynamic `__complete` engine, and the on-disk install/refresh logic) into it. `withCompletionCommand` still works exactly as before, but its `completion`/`__complete`/`__refresh-completion`/`__completion-worker-path` subcommands now load lazily, only when one of them actually runs.

  **Breaking:** `generateCompletion` and `generateBundledCompletionWorker` are no longer exported from the package root. Both were already documented as importing from the `/completion` subpath — update any code that imported them from the root instead:

  ```diff
  - import { generateCompletion } from "politty";
  + import { generateCompletion } from "politty/completion";
  ```

  (same for `@politty/zod`/`@politty/valibot`, and for `generateBundledCompletionWorker`). `withCompletionCommand` itself is unaffected — keep importing it from the package root.

  Builds are also minified now, cutting total published package size by more than half on top of the entry-point reduction above (`@politty/zod`'s dist JS: 620KB → 269KB).

### Patch Changes

- 2bd32e7: chore(deps): lock file maintenance
- Updated dependencies [53fdf95]
- Updated dependencies [2bd32e7]
- Updated dependencies [791cfb8]
  - @politty/zod@0.2.0

## 0.11.9

### Patch Changes

- 45e4ca2: Add `args.$invocation` to expose the CLI name (or alias) a command's `run()` was actually invoked with: `{ name }` when invoked by its canonical name (or run directly, with no subcommand routing involved), or `{ name, aliasFor }` when `name` is one of the command's `aliases` and `aliasFor` is the canonical name it resolves to. This lets `run()` tell which alias was used without hard-coding alias strings to detect the "was this an alias at all" case (`if (args.$invocation?.aliasFor)`).
- 9ca2435: `validateCommand()` now flags a subcommand registered under a `subCommands` key that differs from its own `name` (e.g. `subCommands: { foo: installCommand }` where `installCommand.name === "install"`) as a new `subcommand_key_name_mismatch` error. Routing, help text, shell completion, and `args.$invocation` all key off the registration key rather than the subcommand's own `name`, so a mismatch silently produces a canonical name that disagrees with the command's own declared name. This check only runs when `validateCommand()` is explicitly called (it is opt-in, like the rest of `validateCommand`'s checks) — it does not change runtime behavior.
- Updated dependencies [45e4ca2]
- Updated dependencies [9ca2435]
  - @politty/zod@0.1.2

## 0.11.8

### Patch Changes

- 00f37cf: Support line breaks (`\n`) in descriptions across help and generated docs.

  In terminal help output, multi-line descriptions now have their continuation
  lines indented to stay aligned under the description column. In generated
  Markdown, embedded line breaks are converted to `<br>` so they render as line
  breaks inside a single table cell or list item instead of breaking the
  surrounding table row / list structure.

- f002d3d: Correct `peerDependencies` lower bounds and verify them in CI.

  `peerDependencies` floors had never actually been installed and tested, so Renovate's `rangeStrategy: "bump"` (which is meant for exclusive `dependencies`/`devDependencies` copies, not floors declared for consumers) had silently pushed them past what's really required: `zod` to `^4.4.3` (actually works from `^4.2.1`) and `@inquirer/prompts` to `^8.5.2` (actually works from `^8.3.2`) in `politty` and `@politty/zod`; `@inquirer/prompts` the same way, plus `valibot` to `^1.4.2`, in `@politty/valibot`. Installing the originally-declared `valibot` floor (`^1.0.0`) turned up a real gap instead — `v.multipleOf()`'s bigint overload, which `@politty/valibot`'s adapter type-checks against, isn't present before `1.1.0` — so that floor is corrected upward to `^1.1.0` rather than restored.

  `renovate.json` now widens `peerDependencies` instead of bumping them, and CI installs each package's exact declared peer floor and runs the test suite against it, so a future floor drift gets caught before merge instead of silently shipping.

- Updated dependencies [00f37cf]
- Updated dependencies [f002d3d]
  - @politty/zod@0.1.1

## 0.11.7

### Patch Changes

- 1ce9b90: Split the repository into a pnpm workspace of three packages:

  - `@politty/core` (private): the validator-agnostic framework — parser, runner, help, completion, docs, skill, and prompt layers. It is never published; adapter packages bundle it at build time.
  - `@politty/zod` (new): the user-facing package for building politty CLIs with zod v4 schemas. It registers the zod validator adapter on import, re-exports the full core API, and ships the `politty` bin.
  - `politty`: now a compatibility alias of `@politty/zod`. Runtime modules re-export `@politty/zod` (so mixing the two packages in one process shares a single adapter registry and arg-metadata store), every existing subpath export (`politty/docs`, `politty/completion`, `politty/skill`, `politty/prompt`, `politty/prompt/clack`, `politty/prompt/inquirer`, `politty/augment`, `politty/compile-cache`) and the `politty` bin keep working, and `declare module "politty"` GlobalArgs augmentation still merges. No API changes for existing users.

- ac7e85a: Add `@politty/valibot`: politty with valibot schemas. The new package exposes the same API surface as `@politty/zod` (`defineCommand`, `arg`, `runMain`, docs/completion/skill/prompt subpaths, and the `politty` bin) backed by a valibot validator adapter, and its published build never loads zod. Field metadata is read from `arg()` as well as valibot's `v.description()` / `v.metadata()` pipe actions.

  Supporting this, `@politty/core`'s public types now constrain schemas through the Standard Schema interface, and each adapter package re-pins the schema-taking API (`ArgsSchema`, `defineCommand`, `createDefineCommand`, `arg`) to its own library's schema type — `@politty/zod` keeps politty's historical zod-typed surface, so existing `politty` / `@politty/zod` users are unaffected, and a schema from the wrong library is now a type error instead of a runtime failure.

  Also fixes two things about wrapped args schemas, in both adapters:

  - Field extraction now unwraps the wrapper. A defaulted wrapper keeps an object output type, so `z.object({...}).default({...})` (and the valibot equivalent) type-checks as an args schema, but extraction fell through to its fallback and returned zero fields — positionals were rejected as "Unexpected positional argument" and help, docs, and completion came out empty for the whole command.
  - Unknown-keys detection unwraps too: `z.strictObject({...}).optional()` (or a top-level `.transform()` pipe) reported `strip`, so unknown CLI flags were warned-and-ignored while validation enforced the inner object's strict behavior.

  In `@politty/valibot`, type detection for the `unknown`-based coercion pipe now finds the pipe wherever composition puts it. Because `v.pipe` spreads its base schema, piping a wrapper leaves the pipe on the wrapper node while the `unknown` it wraps has none, so `v.pipe(v.optional(v.unknown()), v.transform(Number), v.number())` was reported as an `unknown` field in help, prompts, and completion instead of a number.

  Published packages no longer ship `.js` files pointing at source maps that were excluded from the tarball — map emit is off now, so `dist/**/*.js` has no dangling `sourceMappingURL`.

  Every published tarball now carries the MIT `LICENSE` alongside the README. `prepublishOnly` copied only `README.md` from the repo root, so the license text the `"license": "MIT"` field refers to was absent from the package itself.

  Docs generation now identifies a schema by its Standard Schema `~standard` marker instead of probing for zod's `safeParse` method. The old probe misread the shorthand `rootDoc.globalOptions` form when one of its options happened to be named `args`, because valibot schemas expose no `safeParse` — generating docs for such a config crashed.

- 26f5cfb: Decouple the core from zod behind a validator-adapter layer (first step of #650).

  - All zod-specific schema introspection and validation now live in a dedicated zod adapter implementing a neutral `ValidatorAdapter` interface; the parser, runner, help, completion, docs, and prompt layers consume only the validator-neutral `ExtractedFields` metadata.
  - politty's built-in commands (`completion`, `skills`, `__complete`, the `politty` bin) describe their args with internal validator-free descriptors instead of zod schemas.
  - As a result, importing `politty` (and `politty/completion`, `politty/docs`, `politty/prompt/*`, `politty/cli`) no longer loads zod at runtime — zod is only loaded when one of your own schemas flows through parsing or validation. `politty/skill` still loads zod solely for the deprecated `skillFrontmatterSchema` export.

  No behavior or public API changes; all existing schemas, types, and error output work exactly as before.

- Updated dependencies [1ce9b90]
- Updated dependencies [20e0eca]
- Updated dependencies [ac7e85a]
  - @politty/zod@0.1.0

## 0.11.6

### Patch Changes

- a8e932d: Point `bin` at a committed `bin/cli.mjs` launcher instead of `dist/cli.js`. pnpm only symlinks a `bin` whose target exists at install time, so a clean checkout of a workspace consuming politty via `workspace:` had no `dist/` yet and silently never got a `node_modules/.bin/politty` link (pnpm/pnpm#10524, #6221, #5570). npm package consumers are unaffected.

## 0.11.5

### Patch Changes

- 3835069: Add Node.js on-disk compile cache (V8 code cache) support for faster warm starts.

  - `runMain` now enables the compile cache automatically (Node.js >= 22.8.0; silent no-op otherwise), so dynamically imported modules such as `lazy()` subcommands skip recompilation. Note this is on by default: CLIs built with politty start writing cache files to `${XDG_CACHE_HOME:-$HOME/.cache}/<command name>/node-compile-cache` (the same XDG convention as the shell-completion workers) on end users' machines. `NODE_COMPILE_CACHE` always takes precedence; opt out or override via the new `MainOptions.compileCache` option (`false` | custom directory).
  - New dependency-free `politty/compile-cache` subpath exporting `enableCompileCache`, for the bin-shim pattern that caches the whole CLI graph (ESM static imports are compiled before any code runs, so full coverage requires enabling the cache in a minimal shim that loads the real entry with a dynamic import). See "Faster Startup (Compile Cache)" in docs/recipes.md.
  - New `politty generate-shim` CLI command (and `generateCompileCacheShim` export) that generates one bin shim per `bin` entry as part of a `postbuild`/`prepack` script. Output paths default to the package's `bin` paths and program names to the `bin` names; `--entry` is repeatable for multi-bin packages (paired in declaration order, or with `--out` paths of the same count) and can be omitted when a conventional built module (`./cli.js`, `./index.js`, ...) sits next to the shim. Refuses to overwrite files it did not generate, and the generated shim starts the CLI without the cache when `politty` is not resolvable at runtime (e.g. fully bundled CLIs) instead of failing.

- 56fdde5: Fix `.d.ts` generation broken by the TypeScript 7 upgrade. TypeScript 7 (tsgo) has no JS compiler API, so rolldown-plugin-dts's default tsc-based DTS generation crashed the build (and the Release workflow). tsdown now generates declarations with the tsgo binary from `@typescript/native-preview`; the emitted declarations are equivalent to the previous tsc output.

## 0.11.4

### Patch Changes

- 05a7b4d: Add `precedingArgs` to the `onUnknownSubcommand` context: the option tokens consumed before the unknown subcommand name across every traversed level (e.g. global flags typed before a plugin command), excluding the traversed subcommand names themselves. Dispatchers can forward `[...precedingArgs, ...args]` so a global flag placed before the plugin command still reaches the plugin.

## 0.11.3

### Patch Changes

- bc7bcfc: Add `SkillCommandOptions.descriptions` to override the description text of the `skills` command and each of its built-in subcommands (`sync`/`add`/`remove`/`list`), letting a host CLI brand the skills command without re-wrapping the command tree by hand. Keys refer to the subcommand's canonical role, independent of any `commandMap` rename — `descriptions.add` still applies after `commandMap.add` renames the subcommand to something else. Omitting `descriptions` (or any of its keys) preserves politty's existing default text exactly.

## 0.11.2

### Patch Changes

- 21e5dce: Add `args.$source(name)` to expose whether a resolved arg value came from an explicit CLI token (`"cli"`), a `field.env` fallback (`"env"`), or neither (`"default"`). This lets a command's `run()` handler distinguish an explicitly-typed value from an environment-variable fallback without re-deriving flag spellings from the schema, and works correctly for `positional` fields even when the typed value happens to equal the env var. `$source` correctly resolves both camelCase and kebab-case field name lookups, and correctly reports `"default"` for a local field that collides with a same-named global field but is resolved via the local schema's own default.

  `$source`'s parameter is typed as a plain `string` rather than a schema-derived key, since a stricter type broke type-checking for the documented discriminated-union `args` pattern.

  Field names starting with `"$"` are now rejected at command-definition time (`ReservedFieldNameError`), since that prefix is reserved for framework-injected helpers like `$source` and is unusable as a real CLI flag anyway (an unquoted `$name` gets shell-expanded before the program sees it).

- c199535: Fix global/local arg collisions on a shared field name. Two changes:

  - Command definitions where a global field and a same-named local field have different definitions (different type bucket, positional vs. flag, or different enum values) now throw `FieldTypeConflictError` at validation time — previously this silently passed even though the two fields didn't actually agree on what values are valid.
  - When the definitions are identical, a flag shared between `globalArgs` and a command's own schema now resolves correctly regardless of where it's typed — including when the command's own field is required and has no default. Previously, typing the flag _before_ the subcommand parsed it correctly as the global value, but the command's own same-named field — having received nothing of its own — would either fail local validation (if required) or unconditionally get overwritten by its own default during the final args merge, discarding what the user actually typed. Typing the same flag _after_ the subcommand already worked correctly and is unaffected.

  Also fixes an unrelated bug found while implementing the above: a `prompt` resolver returning `{ field: undefined }` for a field it chose not to prompt for could previously clobber a real CLI/env value already provided for that field.

  Two smaller follow-ups to the same-name conflict detection:

  - `validateCommand()` now accepts a `globalArgs` option and checks every command and subcommand in the tree against it, so a `FieldTypeConflictError`/case-variant collision on a rarely-invoked subcommand can be caught upfront instead of only at the moment that subcommand actually gets parsed.
  - The same-named field comparison now also considers whether the field is positional, so a global flag and a same-named local positional argument are correctly treated as conflicting rather than as identical.

- 48d54d9: Improve `withSkillCommand`'s type safety and customizability for host CLIs:

  - `withSkillCommand`'s return type now reflects the injected `skills` subcommand (`subCommands.skills` is typed as `AnyCommand` and no longer optional), so consumers no longer need an `as AnyCommand` cast to access it.
  - `SkillCommandOptions.globalArgs` accepts the same schema passed to `runMain`/`runCommand`'s `globalArgs`. When it already declares a same-named _non-positional boolean_ `verbose`/`json` field, `skills add`/`skills sync`'s `--verbose` and `skills list`'s `--json` are automatically omitted from their own schema, so the host's global flag of the same name takes priority — no manual configuration needed. (A same-named non-boolean field doesn't trigger this; politty itself rejects that combination with `FieldTypeConflictError` at parse time, so such a field must be renamed on one side instead.)
  - `SkillFlagOverrides.verbose.alias` renames or disables `skills add`/`skills sync --verbose`'s short alias — a collision independent of `globalArgs`'s field-name auto-detection (e.g. the host's `-v` belongs to an unrelated flag, not one named `verbose`).
  - `SkillCommandOptions.commandMap` lets a host CLI rename `skills add`/`skills remove` and control their aliases: `{ add?: string[]; remove?: string[] }`, where the first array element becomes the subcommand's dispatched name and the rest become aliases. Default: `add: ["add", "install"]`, `remove: ["remove", "uninstall"]`. `withSkillCommand` throws if any resulting name or alias collides with `sync`/`list` or with each other, or isn't a safe token (empty string, leading dash, whitespace, etc.).
  - `SkillCommandOptions.unknownKeys` (`"strict"` \| `"strip"` \| `"passthrough"`, default `"strip"`) controls unknown-flag handling for `add`/`sync`/`remove`/`list`'s own schemas uniformly — set `"strict"` to match a host CLI that uses `z.strictObject()` throughout. `"passthrough"` matches `z.object().passthrough()`: no warning, but (unlike `"strip"`) the flag's value is kept on the parsed args under its raw CLI name instead of dropped. Never affects values that legitimately arrive via `globalArgs`.

## 0.11.1

### Patch Changes

- cdab697: Fix two argv-parsing bugs that silently produced wrong values instead of erroring:

  - An option expecting a value (e.g. `z.coerce.number()`) followed by a negative-number-looking token, such as `--count -5`, no longer treats the flag as boolean `true` and mis-parses the following token as combined short flags. The token is now consumed as the option's value. Other dash-prefixed tokens (`--`, or another flag like `--verbose`) are left alone so they aren't silently swallowed as a literal value.
  - `--flag=true` / `--flag=false` now correctly coerce to booleans for `z.boolean()`-typed fields instead of failing validation with "expected boolean, received string".

- c69cee6: Fix the internal-subcommand bypass in `runMain` incorrectly matching prototype-inherited property names such as `__proto__`, `__defineGetter__`, or `__lookupGetter__`. Previously, invoking a CLI with one of these as the first positional (e.g. `mycli __proto__`) would silently skip the user-provided `setup`/`cleanup`/`prompt` hooks even though no such subcommand was ever registered, because the lookup read through `Object.prototype` instead of checking for an own property.
- fd67602: Fix `engines.node` to accurately reflect the runtime requirement. The package uses `node:util`'s `styleText`, which was added in Node 20.12.0 / 21.7.0; the previous `>=18` declaration allowed installs that crashed on import with `SyntaxError: The requested module 'node:util' does not provide an export named 'styleText'`. The build target was also updated from `node18` to `node20.12` to match.
- 6515894: Fix subcommand resolution (`resolveSubcommand`, `resolveSubcommandWithAlias`, and the shell-completion context parser) incorrectly matching prototype-inherited property names such as `__proto__` or `constructor` as if they were registered subcommands. This follows up on the same class of bug fixed in `runMain`'s internal-subcommand bypass, applying the `Object.hasOwn` guard to the remaining lookups that read through `Object.prototype`.
- df62418: Add the missing MIT LICENSE file (the package has declared `"license": "MIT"` without shipping the license text) and set the previously empty `author` field in `package.json`. Also remove the stale `package-lock.json` that had been accidentally committed to this pnpm-managed project, and pin the `pkg-pr-new` preview-publish tool to an exact version instead of running `pnpm dlx`'s latest unconditionally in a `pull-requests: write` job.

## 0.11.0

### Minor Changes

- 50013d2: Disable default boolean negation unless `negation: true` is set.

  Boolean options no longer accept `--no-<name>` or `--no<Name>` by default. Set `negation: true` to enable and advertise the default negation form, set `negation` to a string to use a custom negation name, or leave it unset / set it to `false` to reject default negation.

## 0.10.1

### Patch Changes

- b4b1dd0: `onUnknownSubcommand` is no longer invoked for a command that defines its own `run`. Such a command's first positional is a real argument, so an installed `<cli>-<name>` plugin must never shadow it — which previously could make the command's meaning depend on what was on PATH. Plugin dispatch now only happens for pure subcommand-group commands (no `run`).

## 0.10.0

### Minor Changes

- b45b891: Positional tokens not consumed by the schema are now surfaced rather than silently ignored.

  For commands with subcommands, any unconsumed bare token that is not a known subcommand name is treated as an unknown subcommand attempt and exits with code 1 (with a did-you-mean suggestion when a similar name exists). Tokens after `--`, dash-prefixed tokens, and tokens that match a known subcommand name are excluded from this check — they fall through to the `unknownKeysMode` positional handling instead.

  For commands without subcommands, behaviour follows the schema's `unknownKeysMode`:

  - `strict` (`z.strictObject` / `.strict()`): exits with code 1
  - `strip` / default (`z.object`): emits a warning and continues
  - `passthrough` (`z.looseObject` / `.passthrough()`): silently ignores (no change)

  Schema-less commands (no `args` defined) now correctly capture all tokens — including flag-like ones such as `-x` — as positionals so stray tokens are still detected.

### Patch Changes

- ebbd553: Extract shared `resolveLongOption()` for long-option resolution, eliminating duplicated negation rules between argv-parser and subcommand-scanner.
- 0429277: Unify the options-rendering paths in `src/docs` through a shared `(rows × columns)` intermediate (`toOptionRows` + `emitMarkdownTable`/`emitMarkdownList`). The markdown table and list renderers, their `*FromArray` variants, and `renderArgsTable`'s column-filtered path now share one place where per-option display decisions (negation handling, alias ordering, placeholder resolution) live.

  Rendered output is unchanged except for one cosmetic detail: `renderArgsTable(args, { columns })` now emits the canonical fixed-width table separator (`|--------|...`) instead of header-length, space-padded dashes (`| ------ | ... |`). The two forms render identically as Markdown.

## 0.9.2

### Patch Changes

- 3d338d5: Show subcommands as `<command>` (required) when the parent command has no `run` handler, and `[command]` (optional) when it does

## 0.9.1

### Patch Changes

- 860dbe2: `skills add` now accepts `install` and `skills remove` accepts `uninstall` as aliases, matching the verbs most package-manager-trained users reach for first. Both spellings dispatch to the same command, so existing invocations continue to work; help output lists the aliases under each command.
- b631ccd: Address Copilot review feedback on `politty/skill`

  - `scanSourceDir` now wraps the source directory's `statSync` in try/catch instead of guarding with `existsSync`. Permission/IO errors (EACCES/EPERM) on the source directory are surfaced as `read-failed` ScanErrors with the original error message, where previously they were silently misclassified as `missing-source`.
  - `assertSafeName` in the installer now also rejects names longer than 64 characters, matching the frontmatter schema's documented 1..64 length constraint. The check stays a deliberately independent (defense-in-depth) duplicate of the schema rather than a shared import.
  - `skills list --json` no longer interleaves scan-error summary lines into stdout. The machine-readable JSON payload stays the only thing on stdout in `--json` mode; per-error stderr warnings still fire so operators can see what was skipped. Previously a malformed source SKILL.md could corrupt the JSON output.
  - `listStatus` now reserves `missing` for dangling canonical symlinks (the only state `removeOwnedSkill`'s cleanup path can actually clean up). A real directory at `.agents/skills/<name>` without a readable SKILL.md is now reported as `unstamped`, which routes it through the no-clobber guard instead of incorrectly promising the slot can be reaped.
  - `installSkill` now refuses up-front when the source path overlaps **any** install destination — the canonical `.agents/skills/<name>` slot or any `SYMLINK_TARGETS` agent slot (e.g. `.claude/skills/<name>`) — in both `mode: "copy"` and `mode: "symlink"`. Previously only copy-mode overlap with the canonical slot was checked: a source sitting at an agent slot survived the canonical check and then got rm-rf'd by `populateAgentDirs`'s own `clearInstallSlot` once the stamp matched, taking the source data with it (and in symlink mode creating a canonical↔agent symlink loop). The copy-mode case where the destination ended up inside the source — recursing until the path/disk limit was hit because the cyclic-symlink detector does not catch it (no symlink involved) — is covered by the same guard.
  - The overlap-guard helper `pathsOverlap` is now boundary-aware: only `..` and `..<sep>...` count as "escaping" the outer path. The previous `startsWith("..")` test misclassified valid same-level siblings whose names happened to start with `..` (e.g. a source at `.agents/skills/<name>/..backup`) as outside, so the guard missed real overlaps and `clearInstallSlot` would have rm-rf'd the canonical slot while the source was nested inside it.
  - `findOwnedInstalledSkills` now distinguishes spec-incompatible legacy names from IO errors when reading an installed skill's ownership. Previously the `try { readInstalledOwnership } catch { continue }` swallowed every throw, so EACCES/EPERM on an installed `SKILL.md` left an unreadable orphan in place while `skills sync` reported success. Names that can't have been produced by this CLI (failing the spec pattern or the 1..64 length) are now filtered out by a local defense-in-depth duplicate of the schema before the call; the catch path is reserved for real IO failures and emits a stderr warning per affected slot.
  - `logScanErrors` now treats `read-failed` errors whose `path === sourceDir` as directory-level failures (matching `scanFailedAtRoot`). A `readdirSync(sourceDir)` failure such as EACCES previously rendered as "Skipping skill at <sourceDir>" with no stdout summary, masking a broken source directory as a single malformed skill.
  - `skills remove` (no-argument path) now branches on `scanFailedAtRoot` before printing its no-op summary, matching `add`/`list`/`sync`. A missing or unreadable `sourceDir` previously rendered as "No skills found in source directory; nothing to remove." — a legitimate-empty-bundle message that contradicted the directory-level warning `loadSkills` already emitted.
  - `removeInstalledSlot` and `clearInstallSlot` now only swallow ENOENT/ENOTDIR from the slot's `lstatSync`; other failures (EACCES/EPERM/IO) propagate. Previously a permissions or IO failure on the slot was silently treated as "nothing to do", so `uninstallSkill` / `installSkill` would report success while leaving the slot intact — and a subsequent install would then fail the no-clobber guard with no actionable context.
  - `findOwnedInstalledSkills` now only treats ENOENT/ENOTDIR on `.agents/skills` as a legitimate "no installed skills" result. Other `readdirSync` failures (EACCES/EPERM/IO) are warned to stderr — previously every throw was swallowed, so a permission failure on the install root made `sync`'s orphan reconciliation and `--exclude` validation silently skip the installed-skill universe, masking a permission problem as success.
  - The no-clobber guard in `installSkill`'s caller (`addSkill`) now uses slot presence + non-dangling-symlink instead of `hasInstalledSkill`, **and** mirrors the route-to-source check used by `cleanupBrokenSlot`/`findOwnedInstalledSkills` when classifying a dangling canonical as reapable. Previously a live symlink at `.agents/skills/<name>` whose target lacks a `SKILL.md` (foreign / partial install) passed the guard (because `hasInstalledSkill` resolves the symlink and finds no file) and was silently unlinked by `clearInstallSlot`, even though `listStatus` already classifies the same state as `unstamped`. The route check additionally protects the dangling case in the shared `.agents/skills/` namespace: a dangling canonical pointing at another politty-based CLI's (now-uninstalled) source dir is no longer treated as "almost certainly ours" — only dangling symlinks that still route into this CLI's `sourceDir` are reaped, matching the rule the other two callers already enforce. The three paths now agree.
  - Re-synced `package-lock.json` with `package.json` so npm-based installs (`npm ci`) can resolve the runtime `yaml` dependency. The lockfile had been left untouched since `yaml` was promoted to a top-level dependency, so anyone installing the package via npm would have ended up without a critical scanner dependency. pnpm-lock.yaml was already in sync.
  - `removeInstalledSlot` and `clearInstallSlot` now refuse to unlink a foreign symlink at an agent-specific slot (`.claude/skills/<name>`). The two functions accept a `restrictSymlinkTo` option that the agent-slot call sites set to the canonical slot, and unlinking proceeds only when the existing symlink routes there. Previously, a symlink another tool installed at the same agent path was silently unlinked: `uninstallSkill` did so during `skills remove`/`sync`, and `populateAgentDirs`'s `clearInstallSlot` did so during `skills add`/`sync`. Stamped canonical slots stay under unconditional ownership (the stamp resolves the ambiguity); the unstamped/dangling cases are handled by the dangling-route guard below.
  - `cleanupBrokenSlot` (the dangling-symlink reaper invoked by `skills remove`/`sync` when our canonical is broken) now applies the same route-to-our-canonical check to each agent-slot symlink before unlinking. Previously the sweep treated any dangling agent-slot symlink with the same skill name as ours; a foreign tool's dangling symlink pointing at its own canonical (in the shared `.claude/skills/<name>` namespace) would have been silently deleted.
  - `cleanupBrokenSlot` and `findOwnedInstalledSkills` now confirm a dangling canonical symlink still routes into this CLI's `sourceDir` before treating it as ours. `.agents/skills/<name>` is a namespace shared by every politty-based CLI (each writes its own ownership stamp); a dangling canonical has no stamp to read, so without the routing check we would silently reap a foreign CLI's stale install during `skills remove`/`sync` (and include it in `--exclude` validation). The lexical containment check resolves the deepest existing ancestor of the (dangling) target through `realpathSync` so it survives macOS `/tmp` → `/private/tmp` remapping, projects mounted via a symlink, and pnpm-style `node_modules` hops. Live canonical symlinks still go through the ownership-stamp path.
  - `removeInstalledSlot` now verifies the canonical-slot symlink's routed-to SKILL.md carries `expectedStamp` before unlinking, matching the route-check that already gates agent-specific slots. Previously a programmatic `uninstallSkill(name, cwd, { expectedOwnership })` would unconditionally unlink a live canonical symlink, so another politty-based CLI's live install in the shared `.agents/skills/<name>` namespace could be deleted. `expectedStamp === null` keeps the legacy permissive behaviour for teardown helpers that opt out of ownership checks.
  - `docs/skill-management.md` no longer claims `skills remove` (no-argument form) cleans up every skill owned by the CLI. The implementation iterates only skills currently discovered in `sourceDir`, so owned orphans (skills the CLI previously installed but no longer ships) survive a bare `remove` — they require `skills sync` or naming them explicitly. The previous wording invited users to expect `remove` to behave like `sync`'s orphan reconciliation.
  - `installSkill` now runs the source-vs-destination overlap guard _before_ `mkdirSync(canonicalParent)` and each `SYMLINK_TARGETS` parent's `mkdirSync`. Previously a failing overlap install (typically a single-skill source rooted at the project directory, so `sourcePath` ⊇ `cwd`) still left freshly-created `.agents/skills/` and `<agent>/skills/` directories inside the source tree before throwing. The pre-check uses a deepest-existing-ancestor + lexical-tail resolution so the comparison still catches `/tmp` ↔ `/private/tmp` realpath remaps when the destination parents don't exist yet.
  - `installSkill` now pre-flights every symlink target's relativity _before_ any `clearInstallSlot` runs. The "absolute target" guard previously lived inside `symlinkOrCopy`, where it only fired after the canonical (or an agent slot) had already been unlinked. On Windows `path.relative` returns an absolute path when the endpoints sit on different drive letters; discovering the absolute target there left the user with no install (the prior owned install was already gone, the new symlink was refused). The pre-flight resolves parents through the same deepest-existing-ancestor helper as the overlap pre-check, so cross-volume sources are surfaced with the "retry with mode: copy" guidance before any state change. The in-line check inside `symlinkOrCopy` is kept as defense-in-depth for programmatic callers that build their own argument set.
  - `listStatus` now scopes `status: "missing"` to dangling canonical symlinks that still route into this CLI's `sourceDir`, matching the cleanup contract enforced by `cleanupBrokenSlot` and `findOwnedInstalledSkills`. A dangling symlink routed to another politty-based CLI's source (the shared `.agents/skills/` namespace) is now reported as `unstamped` instead, so `skills list` no longer promises a `remove`/`sync` sweep that the cleanup path will refuse. Docs updated to reflect the new boundary.
  - Renamed `playground/26-skill-management` to `playground/30-skill-management` so the playground keeps its established unique sequential numbering (`main` already shipped `26-command-alias`).
  - `skills sync` orphan reconciliation now retains owned installs whose source SKILL.md errored this run. Errored source subdirectories (e.g. a transient malformed-frontmatter packaging issue alongside healthy siblings) produced a `ScanError` but no entry in `sourceNames`, so the orphan pass would have rm-rf'd their installs as if the CLI had intentionally dropped them. Errored subdirectories' basenames are now collected from the scan result and treated like `--exclude` entries for the orphan loop, so transient bundle damage no longer silently uninstalls live skills. Root-level scan failures (`scanFailedAtRoot`) still short-circuit the whole orphan pass — the new filter only matters when at least one valid skill keeps cleanup eligible.
  - `cleanupBrokenSlot` now sweeps matching agent-specific slots **before** unlinking the canonical, mirroring the dependency order that `symlinkRoutesTo`'s realpath fallback needs. Previously the canonical was unlinked first; on a project mounted through a symlink the surviving agent-slot symlink's `realpathSync` route check could no longer prove ownership once the canonical was gone, so the matching `.claude/skills/<name>` dangling symlink was left behind. The order swap keeps agent-slot cleanup deterministic regardless of how `cwd` is resolved.
  - `danglingRoutesToSource` now resolves `sourceDir` through the deepest-existing-ancestor helper instead of bailing when `realpathSync(sourceDir)` fails. The `status: "missing"` contract documented in `docs/skill-management.md` covers exactly the case where the source package — and therefore the whole configured `sourceDir` — was uninstalled, but the previous `try/catch` returned `false` in that scenario and left `skills remove <name>` / `skills sync` unable to reap the dangling canonical it was meant to reap. The deepest-existing-prefix fallback keeps the route comparison lexically meaningful even when the directory is absent, matching the same approach already used for the (dangling) target path.
  - `installSkill` now resolves the source path **asymmetrically** when writing the canonical symlink target. Every ancestor symlink (a symlinked checkout, macOS `/tmp` → `/private/tmp`, etc.) gets dereferenced like `realpathSync` would, EXCEPT a `node_modules/<pkg>` (or `node_modules/@scope/<pkg>`) symlink, which is preserved verbatim from that point onward. Previously the source was realpath'd in full, which on pnpm projects baked the volatile `node_modules/.pnpm/<pkg>@<version>_<hash>/node_modules/<pkg>/...` hash path into every install — a subsequent `pnpm update` swapped the hash and left every installed skill dangling. An interim "purely lexical source" approach fixed pnpm but mis-handled a symlinked project checkout: the relative link target then routed back through the shortcut symlink, so a copy/remount of the real project tree would have broken the install. The asymmetric resolver dereferences the project-root portion (so the relative link target stays consistent with the realpath'd install root) while preserving the package-manager hop (so `pnpm update` doesn't strand the install). The overlap guard and copy-mode payload still go through the fully `realpathSync`-resolved source — the guard catches a source-side symlink whose target is nested inside the install root, and the copy payload reads through every symlink so a copy install doesn't leave dangling references back into `node_modules`. The cross-volume `assertRelativeLinkTarget` pre-flight remains correct because cross-drive endpoints are cross-drive lexically as well.
  - Re-exported `SkillFlagOverrides` from the `politty/skill` package entrypoint. The type is part of the public `SkillCommandOptions` surface (`flags?: SkillFlagOverrides`) and is referenced in the API docs, but the package only exposes `./skill`, so consumers wanting to annotate a `flags` override could not import the type directly. The companion types `DiscoveredSkill`, `InstallSkillOptions`, etc. were already exported; this aligns the entrypoint with the documented options surface.
  - `sync`'s orphan-retention guard now protects an install slot at **either** the directory basename or the frontmatter `name` when a source skill emits a `name-mismatch` scan error. `ScanError` carries an optional `skillName` that the scanner populates from the parsed frontmatter for name-mismatch only; the guard now adds both candidates to the protected set. Previously the guard only stored `basename(error.path)`, so if a user renamed the source directory (or the frontmatter name) and the prior install lived under the _other_ name, the orphan pass would silently rm-rf the live install instead of treating the renamed source as a retained (errored) entry.
  - `docs/api-reference.md` now documents the optional `ScanError.skillName` field and lists `SkillFlagOverrides` in the `politty/skill` entrypoint's exported types. Both omissions left the public API reference inconsistent with the actual exports.
  - Re-exported the `ParsedSkillMd` type from the `politty/skill` entrypoint. The type is the named return type of the public `parseSkillMd` function (and is referenced in the API docs), but the package only exposes `./skill`, so consumers wanting to annotate a parsed-SKILL.md result couldn't import the type directly. Docs updated to list the export and inline the shape next to `parseSkillMd`.
  - Documented the copy-mode stamp precondition on `installSkill` across `docs/skill-management.md`, `docs/api-reference.md`, and `SkillCommandOptions`'s `package` JSDoc in `src/skill/types.ts`. The primitive still does not compare ownership, but in `mode: "copy"` it now throws when the source SKILL.md has no `metadata["politty-cli"]` stamp at all (so a second install isn't stranded by the "Refusing to replace non-symlink" guard). The public docs previously claimed the primitive performed no stamp checks of any kind, which would have surprised programmatic callers using copy mode directly.
  - Copy-mode installs now stage the copy at a sibling `<canonical>.partial-XXXXXX` and rename it into place only after the full copy succeeds. A mid-copy failure (unreadable child, cyclic directory symlink, EIO, etc.) used to leave the canonical slot as a real directory — possibly without `SKILL.md` depending on `readdirSync` order — and the next install's `clearInstallSlot` would refuse to replace the stamp-less directory, breaking the documented "re-running converges" idempotency. The staging-and-rename guarantees the canonical slot is either absent or fully populated; the partial sibling is removed on failure (and any sibling surviving a crash is harmless on-disk garbage that future installs ignore).
  - `readStampAt` now only swallows ENOENT/ENOTDIR (a missing SKILL.md, or a broken symlink upstream that surfaces as either) and propagates other read failures (EACCES/EPERM/IO). The function gates `clearInstallSlot`/`removeInstalledSlot`'s destructive branches: a silently-`null` permission failure would either let `uninstallSkill` report success after deleting the canonical slot while leaving an unreadable agent slot behind, or let `clearInstallSlot` throw the misleading "looks like a legacy or manual install" message that points users at the wrong remediation. Symmetric with the ENOENT/ENOTDIR-only carve-out `readInstalledOwnership` already uses for the same reason.

- 7a26f2b: Add `politty/skill` module for managing SKILL.md-based agent skills

  - `withSkillCommand(cli, { sourceDir, package })` wraps a command with `skills sync | add | remove | list` subcommands
  - Frontmatter is validated against the Agent Skills specification (https://agentskills.io/specification): `name` is lowercase-hyphenated, `description` <=1024 chars, `metadata` is a string->string map, and `license`/`compatibility`/`allowed-tools` are accepted. Unknown top-level keys round-trip via `.passthrough()`
  - Installer populates `.agents/skills/<name>` (canonical) and each agent-specific dir (e.g. `.claude/skills/<name>`) from the source; the materialization is controlled by `mode`: `"symlink"` (default — source updates propagate live; throws with guidance to retry with `"copy"` on filesystems without symlink support, e.g. Windows without Developer Mode) or `"copy"` (recursive copy that works anywhere but requires re-running `sync` to propagate updates). Agent-specific slots route through the canonical slot so one `sync` swaps all hops at once
  - Source SKILL.md must pre-declare `metadata["politty-cli"] = "{package}:{cliName}"`; `skills add` / `skills sync` refuse to install a skill whose authored stamp does not match the expected `{package}:{cliName}`, and `remove` / `sync` refuse to delete skills owned by another tool. Copy-mode installs carry the stamp because the source SKILL.md is copied verbatim. The installer never writes to SKILL.md — the stamp is authored at package time, not rewritten at install time
  - `sync` also removes orphans — skills the CLI previously installed but no longer bundles
  - Scanner returns `{ skills, errors }`; invalid SKILL.md files surface as warnings instead of being silently skipped. Symlinked skill dirs and symlinked SKILL.md files are accepted (npm packages already execute arbitrary JS on install, so refusing symlinks here would not raise the trust boundary)
  - `withSkillCommand` throws if the host command already defines a `skills` subcommand

- 0dd20eb: Improve `politty/skill` ergonomics based on usage feedback
  - `skills sync --exclude` now uses `-x` as its short alias instead of `-e`, sidestepping the common collision with CLI-level global flags. Override or disable per CLI via `flags.exclude.alias` (string to rename, `false` to drop the alias entirely).
  - `withSkillCommand` resolves the install root by walking up from `process.cwd()` to the closest `.git/` or `package.json`, falling back to `process.cwd()`. This stops `<sub>/.agents/skills/...` from appearing when the CLI is invoked from a project subdirectory. Override with the new `cwd` option (e.g. the directory of a CLI-specific config file). The programmatic primitives (`installSkill`, `uninstallSkill`, `hasInstalledSkill`, `readInstalledOwnership`) keep their original `process.cwd()` default — find-up only applies inside `withSkillCommand`'s subcommands.
  - `withSkillCommand` appends a one-line skills usage hint to the wrapped command's `description` (separated from the host description by a blank line so `--help` renders it as its own paragraph) so `--help` advertises the skills subcommand. Pass `descriptionAppend: false` to opt out, or a string to override the hint.
  - `skills add` and `skills sync` accept `--verbose` / `-v`, which prints the install path and resolved mode for each installed skill.
  - `skills list` now reports a per-skill `status` (`installed`, `not-installed`, `foreign`, `unstamped`, `missing`, `unreadable`) in both text and JSON output, surfacing common packaging mistakes (e.g. `politty-cli` typos installed under another stamp) without having to hand-inspect `.agents/skills/<name>`.
  - `skills sync`, `skills remove`, and per-skill scan errors now print explicit summary lines on stdout (`No skills installed (all skills excluded).`, `nothing to remove`, `Skipped N skill(s) due to scan errors`) so an empty result is no longer silent in stdout-only pipelines.
  - `skills add` now accepts multiple skill names (`skills add commit review`) and pre-validates every name against the source directory before installing. Any unknown name aborts the run with a single error listing all unknown names — previously `skills add valid nonexistent` silently dropped the typo and exited 0 because only the leading positional was bound.
  - `skills sync --exclude` now aborts with an error when an exclude value matches neither a source skill nor an already-installed owned skill (e.g. typos like `--exclude nonexistent`). Every unknown name is listed in a single error so the whole invocation can be fixed in one round-trip, mirroring `skills add`'s unknown-name handling — previously the typo was a silent no-op. Installed orphans (skills this CLI used to ship and you want sync to leave in place) remain a legitimate exclude target.
  - Documented symlink target convention (relative, realpath-resolved), atomicity (per-call non-transactional, multi-skill fail-fast, idempotent on re-run), and the Windows / no-symlink-filesystem fallback to `mode: "copy"` in `docs/skill-management.md` and the `installSkill` JSDoc.
  - `installSkill` now creates each symlink at the realpath-resolved parent directory, matching the realpath-resolved relative target so `linkPath` and `linkTarget` share the same prefix style. Previously the link was written at the un-resolved parent while the target was computed from the resolved one — an asymmetry that POSIX kernels happen to resolve correctly but that drifts from the code's stated intent on filesystems with logical-`..` semantics.
  - `installSkill` now refuses to write an absolute symlink target and throws with guidance to retry with `mode: "copy"`. This guards the documented "relative target" contract on Windows where `path.relative()` falls back to an absolute path when the source and install root straddle different drive letters.
  - `parseFrontmatter` now surfaces YAML parse errors via a new `parseError` field, and `scanSourceDir` includes that message in the `parse-failed` ScanError. A malformed frontmatter fence used to surface as a downstream "name: Required" Zod error; now the actual YAML cause is reported, which is what the user needs to fix.
  - `scanSourceDir` no longer swallows `statSync` errors on individual source entries. EACCES / EPERM / IO failures on a single entry are now surfaced as `read-failed` ScanErrors so one unreadable subdirectory does not hide silently. ENOENT on a non-symlink entry is still skipped (a racing remove between `readdir` and `stat`), but ENOENT on a symlink entry is reported as a dangling-symlink `read-failed` error so a stale monorepo path doesn't disappear from the scan without a trace. Likewise, IO failures from the `SKILL.md` presence check (previously swallowed as "absent") now propagate as `read-failed` rather than letting an unreadable candidate silently vanish.
  - `skills sync` now emits a distinct stdout summary when the source directory itself failed to scan (`No skills installed (source directory scan failed; see warnings).`), so a stdout-only pipeline can tell apart a legitimate empty bundle from a misconfigured source path. `logScanErrors` mirrors this on stdout with a one-line "Source directory scan failed" notice when any directory-level error is collected.
  - `SYMLINK_TARGETS` is now exported from `installer.ts` and consumed by `commands.ts`'s dangling-symlink reaper, removing the previous comment-synced duplicate `AGENT_SLOT_DIRS` so the slot enumeration has a single source of truth.
  - `skills add`, `skills sync --exclude`, and `skills remove` typo diagnostics now spell out the universe of skill names the user could have meant. Each command lists only the names its argument actually accepts: `add` shows `Source: …`, `remove` shows `Installed: …`, `sync --exclude` shows both. Previously `--exclude`'s error told the user "not found in source or installed" without ever showing the installed list, and `remove`'s no-op message offered no recovery hint at all.
  - `skills add` and `skills list` now mirror `sync`'s scan-failure handling: when the source directory scan fails at the directory level they emit a distinct stdout summary (`No skills installed (source directory scan failed; see warnings).` / `Source directory scan failed; see warnings.`) instead of the misleading "No skills found in source directory.", which previously made a configuration error look like a legitimately empty bundle.
  - `skills list` adds a sixth `status`, `unreadable`, for slots whose `SKILL.md` is present but fails to read (EACCES / EPERM / IO). Previously these were silently rolled into `unstamped`, which conflates "the file has no stamp" with "the file can't be opened". A warning is also logged so the user can act on the underlying cause.
  - `installSkill` now refuses up-front when `mode: "copy"` is requested and the source SKILL.md lacks a `metadata["politty-cli"]` stamp. Without a stamp on the source, `clearInstallSlot` can never match its `expectedStamp` on a re-install, so the first install would succeed and every subsequent one threw "Refusing to replace non-symlink…" with no actionable hint. The new error names the missing field and points to the fix.

## 0.9.0

### Minor Changes

- b7c8ebc: Reduced installation size (2.9MB to approx. 630KB, approx. 78% reduction)
  - Excluded source maps (.map) from the distribution
  - Explicitly excluded build artifacts such as build cache (tsconfig.tsbuildinfo) using the files field
  - BREAKING: Discontinued CJS distribution and changed to ESM-only (loading via require() is no longer possible, removed .cjs and index.d.cts)

### Patch Changes

- dfd1241: Removed the `string-width` runtime dependency
  - Replaced it with a lightweight built-in implementation (using Node's `stripVTControlCharacters` for ANSI stripping) used by the Markdown renderer
  - `politty` now has zero runtime dependencies

## 0.8.0

### Minor Changes

- 16b8503: Make `files`-mode documentation fully generated (marker-free) by default and resolve template links by specificity.
  - **Fully generated `files` output by default (breaking).** `files`-mode generation no longer emits `<!-- politty:...:start/end -->` markers; each file is regenerated as a whole. With `targetCommands`, only files containing a target command are processed, but each is rebuilt in full. Set the new `customizable: true` option on `GenerateDocConfig` when you want to hand-edit the output and have politty preserve your edits via markers (in-place section updates). When `customizable` is set, a command whose generated output gains a section the file lacks is reported as a non-fatal warning (run with `POLITTY_DOCS_DOCTOR=true POLITTY_DOCS_UPDATE=true` to insert it, or leave it removed to opt the section out). `path`/`rootDoc` output still uses markers; `templates` remain marker-free.
  - **Specificity-based link resolution.** Cross-output links now point at the output that renders a command most specifically — a dedicated per-command page (`{{politty:command:config}}`) wins over a full-tree page (`{{politty:command}}`) for that command and its descendants, regardless of registration order.
  - Adds a `markerless` option to `DefaultRendererOptions`.

### Patch Changes

- eea3f6a: Add template-based documentation generation. A new `templates` option on `GenerateDocConfig` maps output paths to template files containing `{{politty:...}}` placeholders; the output is fully generated from the template and contains no politty markers. Templates can exclude specific placeholders with `politty.exclude` front matter.

## 0.7.0

### Minor Changes

- fc88d86: Add `onUnknownSubcommand` option to `runMain` for CLI plugin dispatch.

  When a positional argument is not a known subcommand at any level whose command exposes subcommands, the handler is invoked with the command path traversed so far (`commandPath`), the unknown name, and the args that follow it. Returning a number treats the command as handled and exits with that code; returning `undefined` falls back to the default unknown-subcommand/help behavior. This enables `gh`-style external plugin binaries at the root (`mycli foo` → `mycli-foo`) and nested under known subcommands (`mycli foo bar` → `mycli-foo-bar`). The handler is skipped for internal (`__*`) completion invocations.

  Also exports the `UnknownSubcommandHandler` type.

## 0.6.0

### Minor Changes

- 7167924: Add runtime dispatcher shell completion with fast static-worker paths.

  The default `completion <shell>` output now resolves the active CLI executable at completion time and uses bundled or cached static workers for fast bash, zsh, and fish completions. This keeps project-local binaries working with tools such as `direnv`, `mise`, and `node_modules/.bin`, while avoiding a JavaScript process on common warm completion paths.

  Politty-based CLIs can generate bundled workers with `generateBundledCompletionWorker()` from `politty/completion` or the `politty generate-worker` package-script CLI.

  Existing users:

  - Existing `eval "$(mycli completion bash)"` and `eval "$(mycli completion zsh)"` setup keeps working and now uses dispatcher mode by default.
  - Existing fish users can rerun `mycli completion fish --install` after upgrading to refresh the fish autoload file.
  - If you saved a generated static completion script and want the new dispatcher behavior, regenerate it with `mycli completion <shell>`.
  - If you prefer the previous command-tree script that does not resolve the active binary at TAB time, use `mycli completion <shell> --static`.

  New users:

  - Use `mycli completion bash`, `mycli completion zsh`, or `mycli completion fish --install` for the default dispatcher setup.
  - For published CLIs, generate and ship a bundled worker artifact with `politty generate-worker --bin dist/cli/index.mjs --program mycli --shell zsh --verify` to avoid first-TAB worker generation.
  - For package layouts that cannot be represented with package-relative worker paths, enable `bundledWorker.queryCommand` so the dispatcher can ask the CLI for `__completion-worker-path <shell>` on the miss path.

## 0.5.1

### Patch Changes

- 6c1a89e: Make generated shell completion scripts self-refresh when saved to disk. Existing eval-based setup keeps working, while static bash/zsh/fish completion files generated by this release can refresh themselves after the CLI binary changes.

## 0.5.0

### Minor Changes

- dc1afef: Add `completion.custom.resolve` for in-process JS dynamic completion. The resolver receives a `DynamicCompletionContext` (current word, shell, other parsed arg values, previously supplied values) and returns candidates synchronously or via Promise. Static shell scripts (bash/zsh/fish) now delegate to `<program> __complete --shell <shell>` whenever a field uses `resolve`; the generated bash delegate stays compatible with Bash 3.2. Specifying more than one of `choices`, `shellCommand`, `resolve`, or `expand` on the same field throws.

  Type-level note: `generateCandidates(context, { shell })` now returns `Promise<CandidateResult>` and takes a required second argument. `__complete`'s internal `run` is async. Callers using only the high-level `withCompletionCommand` flow are unaffected.

### Patch Changes

- bbbad4f: Add `completion.custom.expand` for value completion that is pre-enumerated at script-generation time and baked into the static shell script. The user supplies `dependsOn` (sibling arg names that must have static `choices` or an enum schema) and `enumerate(deps)`; politty walks the cartesian product of the dependsOn values, calls `enumerate` for each combination, and emits Bash 3.2-compatible scalar variables, a hoisted associative array (zsh), or an inline switch (fish) keyed on those values. No Node process is spawned at TAB time — the shell dispatches via a case lookup or indirect-expansion lookup, taking the same `<10ms` path as static `choices`. Specifying more than one of `choices`, `shellCommand`, `resolve`, or `expand` on the same field throws.

## 0.4.16

### Patch Changes

- 6f75710: Add auto-refresh for shell completion caches.

  Generated bash/zsh/fish scripts now embed a `# politty-bin-sig: <mtime>` header. The cache is regenerated automatically through two complementary paths:

  - A small rc-loader snippet (printed by `<program> completion <shell> --loader`) that bash/zsh source on every shell startup. It compares the binary's mtime against the cache header and rewrites the cache when they differ before sourcing it.
  - A detached `__refresh-completion` child that `runMain` spawns on every CLI invocation, keeping caches warm even when shells aren't restarted.

  For fish, the autoload file written by `<program> completion fish --install` ends with a self-rewriting block that runs on TAB and replaces itself when stale.

  New `--install` and `--loader` flags on the `completion` subcommand. New `WithCompletionOptions.cacheDir` and `WithCompletionOptions.programVersion`. Set `POLITTY_NO_COMPLETION_REFRESH=1` to disable the runMain background hook.

- 83ca319: Add a `negation` option for boolean fields. Set it to a string (e.g. `"disable-cache"`) to replace the default `--no-<name>` form with a custom name, to `true` to keep the default `--no-<name>` and advertise it in help/docs/completions, or to `false` to disable negation entirely (both the default `--no-*` and any custom name are rejected). An optional `negationDescription` renders a separate row in help and generated docs. Help output, generated documentation, and shell completions (bash/zsh/fish) all reflect the configuration. Non-boolean fields are rejected at the type level and at runtime.
- 98de327: Fix Windows path separators leaking into generated docs:

  - Cross-file Markdown links now use forward slashes (`commands/config.md#config`) instead of `commands\config.md`, so links render correctly on every Markdown renderer.
  - Index marker scopes embedded in `rootDoc` files (`<!-- politty:index:<path>:start -->`) are normalized too, so docs generated on Windows can be regenerated on macOS/Linux without silently skipping the index update.

- 5a10050: Fix typecheck failure under `@typescript/native-preview` ≥ 20260504.

  Zod's registry rewrites the meta type through `$replace<Meta, S>`, and newer TypeScript builds expand the generic `then` signature on `PromiseLike<void>` inside `effect`'s return type during that rewrite, producing a structural type that is no longer assignable to the original `ArgMeta`. The runtime value is unchanged, so `getArgMeta` now restores the static type at the boundary with a localized cast.

## 0.4.15

### Patch Changes

- 161151d: Add command alias support for subcommands. Commands can now define `aliases` in `defineCommand()` to allow invocation by alternative names. Aliases are displayed in help output, documentation, and shell completions, with validation to prevent conflicts.

## 0.4.14

### Patch Changes

- dbd71fe: Extend `alias` to accept `string | string[]`. Multi-character entries
  become additional long options (e.g. `alias: "to-be"` accepts both
  `--tobe` and `--to-be`), and arrays allow combining short and long
  aliases (`alias: ["v", "loud"]`). Kebab-case long aliases also accept
  their camelCase variant.

  Add `hiddenAlias` (same shape as `alias`) for names the parser should
  accept without surfacing them in help, generated docs, or shell
  completion — useful for legacy or deprecated option names.

## 0.4.13

### Patch Changes

- caa32e4: Add `politty/prompt` module for interactive missing-option prompts with TTY detection, discriminatedUnion support, and pluggable adapter interface. Ships with two adapters: `politty/prompt/clack` (@clack/prompts) and `politty/prompt/inquirer` (@inquirer/prompts).
- 1db0f98: Switch CI runner from ubuntu-slim to ubuntu-latest to fix knip memory allocation failure with oxc-parser
- 200ac28: Use FileConfig.title and description in deriveIndexFromFiles for index category generation
- 34ad15e: Use oxfmt JavaScript API instead of CLI subprocess for formatting in tests

## 0.4.12

### Patch Changes

- 2f5afbf: Add POLITTY_DOCS_DOCTOR mode to detect and insert missing section markers in existing documentation files

  Fix duplicate validation error display: remove direct error logging from runCommandInternal (programmatic API) and add displayErrors option to runMain for controlling error output

## 0.4.11

### Patch Changes

- bae8af4: Show description for empty xor variants in help output and generated docs instead of silently skipping them

## 0.4.10

### Patch Changes

- b908f86: Add dual-case (camelCase/kebab-case) access for command args in both types and runtime
- c2cecc3: Clear stale section marker content when generated output no longer includes the section (e.g., options emptied by globalArgs filtering). In check mode, stale markers are now reported as diffs, which may cause CI to fail if markers are out of sync.

## 0.4.9

### Patch Changes

- 5406787: Automatically clean up orphaned section markers for deleted commands in update mode. Wrap global options link with section marker so it is not silently dropped in section-level marker mode.

## 0.4.8

### Patch Changes

- 93d6618: Add `effect` callback to `arg()` metadata for executing side effects after argument parsing and validation. The effect `value` parameter is type-safe via Zod schema output type, and `EffectContext.globalArgs` provides typed access to global args (via declaration merging) in command arg effects.
- 6a07e83: Fix transform (pipe) schemas breaking flag detection by using correct Zod v4 `def.in` property and handling pipe type in `extractFields`

## 0.4.7

### Patch Changes

- ca62fe5: add global setup/cleanup hooks to runMain and runCommand options

## 0.4.6

### Patch Changes

- e3e5936: Support bidirectional camelCase/kebab-case CLI argument resolution. Fields defined in either case now accept CLI input in both formats. Also adds `--noCamelCase` and `--no-kebab-case` boolean negation and blocks the mixed `--no-camelCase` form. Includes collision-safe alias registration and `definedNames` guard that prevents field names starting with "no" from being misinterpreted as boolean negation.
- 14ed3c8: Add variant-aware markdown rendering for union, xor, and discriminatedUnion schemas in doc generation

## 0.4.5

### Patch Changes

- 00df8e4: Add runtime global options and documentation enhancements
  - Add `globalArgs` option to `runMain`/`runCommand` for runtime global options shared across all subcommands
  - Add `createDefineCommand<TGlobalArgs>()` factory and `GlobalArgs` interface for type-safe global args access
  - Add subcommand scanner to recognize global flags before/after subcommand position
  - Add `Global Options:` section and `[global options]` usage line to help output
  - Propagate global options to all subcommand levels in shell completion scripts
  - Add `PathConfig` API as a simpler alternative to `files` for documentation output configuration
  - Add `RootCommandInfo` for root document customization (title, description, header, footer)
  - Auto-generate global options anchor and cross-file links in documentation
  - Auto-derive `rootDoc.globalOptions` from `globalArgs` schema in `generateDoc`
  - Validate global schema: reject duplicates, positional fields, and reserved aliases (`-h`/`-H`)
  - Handle global/local flag collision (local takes precedence)

## 0.4.4

### Patch Changes

- 0799021: Fix new subcommand insertion position in targetCommands mode. Previously, auto-expanded subcommands were appended to the end of the file instead of being inserted at the correct alphabetical position among siblings.

## 0.4.3

### Patch Changes

- 2082857: Fix stdout truncation when piped (e.g., `eval "$(cli completion zsh)"`)

  Drain stdout buffer before calling `process.exit()` in `runMain`. When stdout is a pipe, Node.js buffers writes asynchronously. Without draining, large outputs (such as shell completion scripts) could be truncated, causing shell syntax errors like `zsh: unmatched "`.

## 0.4.2

### Patch Changes

- f2145f2: feat(completion): add `matcher` glob pattern support for file filtering (e.g., `.env.*`)

## 0.4.1

### Patch Changes

- 763a1d9: Refactor shell completion to thin shell wrappers with `__complete` delegation and fix extension filtering
  - Refactor shell scripts (bash/zsh/fish) to thin wrappers that delegate to `__complete --shell={shell}`
  - Resolve shellCommand execution and file extension filtering in JS via `@ext:` metadata protocol
  - Fix zsh `_files -g` fallback showing all files when no extensions match (file-patterns zstyle)
  - Fix bash inline `--opt=value` completion, glob expansion, and stale COMPREPLY
  - Fix fish prefix completion bug (`commandline -ct` not always included)
  - Add `NoFileCompletion` directive for enum/choices value completions
  - Add comprehensive shell completion E2E tests across bash/zsh/fish (zpty, expect, complete --do-complete)
  - Split shell completion tests into per-shell vitest projects with CI matrix parallelization
  - Add shell completion guide documentation (`docs/shell-completion.md`)

## 0.4.0

### Minor Changes

- 73aa8c2: Replace command-level markers with section-level markers

  Markers have changed from `<!-- politty:command:<path>:start/end -->` to per-section markers like `<!-- politty:command:<scope>:heading:start/end -->`, `<!-- politty:command:<scope>:description:start/end -->`, etc.

  Index markers now include a scope parameter: `<!-- politty:index:<scope>:start/end -->`.

  This enables users to selectively customize individual sections (heading, description, usage, arguments, options, subcommands, examples, notes) by removing their markers, while keeping other sections auto-generated.

## 0.3.3

### Patch Changes

- eab1560: Fix table alignment in Markdown renderer when cells contain inline formatting (backticks, bold, italic) or full-width characters. Column widths are now calculated based on visual width using string-width instead of string length.

## 0.3.2

### Patch Changes

- eb25582: Add dynamic shell completion via `__complete` command
  - Add `__complete` command that outputs completion candidates at runtime
  - Support dynamic completion mode with `--dynamic` flag in completion command
  - Auto-include `__complete` in `withCompletionCommand()` by default
  - Add context-aware completion parsing for subcommands, options, and positional arguments
  - Support completion directives for file/directory completion

## 0.3.1

### Patch Changes

- 582600a: Add globalOptions and index marker support for documentation generation

## 0.3.0

### Minor Changes

- 7289e4d: Make `programName` parameter optional in `createCompletionCommand` and `withCompletionCommand`, defaulting to `rootCommand.name`

## 0.2.2

### Patch Changes

- b08beb5: Add markdown table syntax support to the terminal markdown renderer

## 0.2.1

### Patch Changes

- f447c8d: Add lightweight markdown renderer for styled terminal help notes with support for headings, lists, code blocks, blockquotes, and GitHub alert syntax
- 92f3dc3: Show required/optional status in options documentation output

## 0.2.0

### Minor Changes

- ac11f29: Auto-prepend full command path in documentation examples via `commandPrefix` option in `ExamplesRenderOptions`

### Patch Changes

- 11fa620: Fix zsh completion error when loading via eval by using compdef instead of direct function call

## 0.1.2

### Patch Changes

- 1d0fc53: Add `renderArgsTable` and `renderCommandIndex` functions for documentation generation.
  - `renderArgsTable`: Render args definitions (like `commonArgs`) as markdown options table
  - `renderCommandIndex`: Generate categorized command index tables with links to documentation

## 0.1.1

### Patch Changes

- 70d35f1: Export `parseArgv` function and related types (`ParsedArgv`, `ParserOptions`) from the main entry point.

## 0.1.0

### Minor Changes

- b4d3be6: Initial release of politty - A type-safe CLI framework built on Zod.

  Features:

  - Type-safe argument parsing with Zod schemas
  - Positional arguments and named options (flags)
  - Subcommands with infinite nesting and lazy loading
  - Lifecycle hooks (setup, run, cleanup)
  - Automatic help generation
  - Environment variable support
  - Discriminated union for mutually exclusive options
