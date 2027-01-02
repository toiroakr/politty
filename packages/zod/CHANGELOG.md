# @politty/zod

## 0.11.4

### Patch Changes

- ce8b6e0: chore(deps): update dependency @inquirer/prompts to v10.0.3

## 0.11.3

### Patch Changes

- 5b8e19a: Declare the content mapper's `.politty` extension in each package, so `contentMappers` entries in `tsconfig.json` no longer need `"extensions": [".politty"]`. Existing entries that list it keep working.
- 3325e1c: chore(deps): update dependency @inquirer/prompts to v10.0.2

## 0.11.2

### Patch Changes

- 30da291: Fix `cleanup` being skipped when the terminal closes: a second SIGHUP could end the process while the first was being handled, a write failing with `EIO` before SIGHUP arrived ended it with an uncaught error, and a terminal closed after `run` had returned cut `cleanup` and the global `cleanup` short.

  After SIGHUP or such a write error, a command that has not ended within 30 seconds now exits with code 1. `gracefulShutdown: { terminalCloseTimeoutMs }` changes the limit, and `Infinity` removes it. `interruptOn` can be omitted, which means every stop signal.

  Since the previous release, `runMain` stops a command on SIGHUP. With `gracefulShutdown: true`, a SIGHUP that follows another stop signal interrupts it. A command that has to finish releasing something after Ctrl+C even when the terminal is then closed can set `gracefulShutdown: { interruptOn: ["SIGINT", "SIGTERM"] }`.

## 0.11.1

### Patch Changes

- 0babecc: `gracefulShutdown` accepts `{ interruptOn: [...] }`, which names the signals that interrupt a command while it is stopping. With `{ interruptOn: ["SIGINT"] }`, a SIGTERM that follows the first signal no longer cuts the shutdown short.

  `runMain` now handles SIGHUP, which a closing terminal sends, like SIGINT and SIGTERM. The command's `cleanup` and the global `cleanup` run, where the process used to end at once. A command that listens to SIGHUP for something else, such as reloading its configuration, is stopped by it too.

## 0.11.0

### Minor Changes

- 11501b7: TypeScript now reports undeclared argument names in commands that omit a local args schema. Previously, a condition such as `if (args.verbose)` could pass type checking even when the CLI did not define `verbose`.

  If an option comes from `runMain` at runtime, make its type available to the command. For example, use `const defineAppCommand = createDefineCommand<{ verbose: boolean }>()` and define the command with `defineAppCommand`. You can also augment `GlobalArgs` or enable the content mapper on adapters that provide it. For dynamic lookups, narrow the key to a declared option name. Runtime parsing is unchanged.

## 0.10.3

### Patch Changes

- b4801a1: fix(deps): update dependency @inquirer/prompts to v10
- d9b4a25: chore(deps): update dependency @inquirer/prompts to v10.0.1
- 4e15946: Fix `skills add`, `sync`, and `remove` damaging skills that pnpm linked from a dependency. Such a skill is now left as it is with a warning, and `skills list` reports it with the status `pnpm`.

  Fix `skills add` deleting the skill it just installed when `.claude/skills` is a symlink to `.agents/skills`, and leaving a partial install when another tool already occupies `.claude/skills/<name>`.

## 0.10.2

### Patch Changes

- c5232f6: Export `extractGlobalArgs(argv, extractedGlobalFields)`, which reads the global options from a command line without knowing the command, wherever they sit relative to a subcommand name, and ignores everything after `--`. A program that has to read `--json`, `--profile` or `--env-file` before it has resolved the command no longer needs its own argv scanner: it reads short-option bundles whose letters are all global options (`-je .env`), attached values (`-pNAME`) and negation spellings (`--noJson`) as the parser does.

## 0.10.1

### Patch Changes

- f89ece5: chore(deps): update dependency @inquirer/prompts to v8.8.2
- b6ca186: fix(deps): update dependency @inquirer/prompts to v9
- f4af30e: chore(deps): update dependency @types/node to v26.6.12
- ab6330a: Refuse a string or number option that is given no value, and an empty or blank value for a number option, instead of reading them as `true` and `""`.

  `--limit` and `--limit --yes` used to reach a coercing schema as `true`, so `z.coerce.number()` read them as `1`, and `--limit=` was read as `0`: in a CLI where `0` means "no limit", `prune --limit --yes` ran with a limit of 1 and `prune --limit=` ran with none. A command now fails with `Option --limit requires a value.` (exit code 2) before its schema runs. `--limit=` and `--limit=" "` fail for a number, and `--name=` is still the empty string for a string.

  Options whose type can take `true` (a `z.literal(true)` flag, a union with a boolean, `z.any()`) are not affected. In a union, an option is refused only when every member of the union refuses it, so `--limit=` still reaches a member that reads a string. Array options and options declared in `globalArgs` are not checked yet.

  `parseArgv` still returns `true` for such an option and now also lists its name in `missingValues`, which is absent when every value option got a value.

## 0.10.0

### Minor Changes

- 0c9dc00: Count a section placeholder such as `{{politty:command:config:set:examples}}` as placing its command only when the section expands to something. Before, a placeholder for a section the command does not have (no examples, no options, or options that are all global) expanded to nothing yet still satisfied the `targetCommands` check, so the command stayed a row in the Commands table with no section and `generateDoc` and `assertDocMatch` passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs whose only placement of a command is such an empty section now fail. Render the command with a placeholder for a section it has, or leave it out with `ignores` or `politty.exclude`.

  When the unplaced-command error names a command that one template excludes while another template that places its parent does not, it now names both, e.g. `"config set" (excluded in a.md, but still placed by b.md; add politty.exclude there)`.

## 0.9.0

### Minor Changes

- 5fe32ef: Fail `generateDoc` and `assertDocMatch` when `targetCommands` is set and a target or a command under it is rendered by no file or template. Before, splitting a target into section placeholders such as `{{politty:command:config:heading}}` and `{{politty:command:config:subcommands}}` left a subcommand added later with only a row in the Commands table, and both update and check passed.

  Breaking change (hence a minor bump under the pre-1.0 policy): configs that left such a command out now fail, including a target that only its subcommands' placeholders render, a target `""` whose template renders only some root sections, and a `files` entry with `noExpand`. Render each command with a whole-command placeholder for it or an ancestor, a section placeholder of its own, or a `files` entry; leave it out with `ignores` or with `politty.exclude` in every template that has a placeholder of its parent; or remove it from `targetCommands`.

## 0.8.1

### Patch Changes

- 91cf13c: Make `--help`, `--help-all` and `--help-json` describe subcommands registered as loader functions (`heavy: async () => heavyCommand`).

  Help used to list such a subcommand by name only, with no description, options, or nested subcommands, because it carries no synchronous metadata. `--help` now calls the loader functions of the direct subcommands of the command it shows, and `--help-all` and `--help-json` call them at every level. A loader that throws leaves its subcommand listed by name only. Aliases of a command that a loader function returns are still not listed, since routing cannot resolve them. `generateHelp` and `generateHelpData` stay synchronous and take the loaded commands in the new `loadedSubCommands` option.

## 0.8.0

### Minor Changes

- 053f6a9: Check the `args.$deps` type of every subcommand when its parent is defined, and let the content mapper derive `Deps` from `runMain(cli, { deps })`.

  A subcommand that needs `$deps` its parent does not declare is now a type error on `subCommands` (`SubCommandNeedsDeps<...>` names both types), instead of an `args.$deps` that is `undefined` at run time. A parent made with plain `defineCommand` declares `Deps`, so a project that gives its subcommands a type with `createDefineCommand<GlobalArgs, AppDeps>()` and keeps a plain root must define the root with the same factory, extend `Deps` with `declare module`, or let the content mapper derive `Deps`. A subcommand from plain `defineCommand` needs the `Deps` interface, so it fits a parent whose `args.$deps` type is assignable to `Deps`. `lazy(meta, load)` is checked against both `meta` and the command `load` returns (`LazyCommand` and `lazy()` take the loaded command's type as a second type argument, defaulting to `AnyCommand`), and a loader that returns one of several commands is checked against each. A `runCommand<R>(...)` call still skips the check.

  The content mapper reads `deps` next to `globalArgs`, so commands can use plain `defineCommand` for both. It no longer reports a `runMain` call that sets neither (`runMain(cli)`), which has nothing to derive. It still reports an entry with no `runMain` call, and a call whose `globalArgs` or `deps` it cannot read (a spread such as `{ ...base, deps }` counts, since it may carry the other option). The messages for these problems now name `deps` as well as `globalArgs`. A `deps` that is not an object type (`unknown`) extends `Deps` with nothing instead of failing in the generated file.

### Patch Changes

- 2d23c16: Prefer own case-variant options over inherited properties, and keep dynamic shell completion records intact by omitting unrepresentable values and metadata and normalizing description delimiters.

## 0.7.10

### Patch Changes

- c1153e7: Add the `deps` option to `runMain` and `runCommand`. Every command receives it as `args.$deps` (non-enumerable, like `$agent`), so tests can pass fakes to `runCommand` instead of mocking modules. Type it with the second type argument of `createDefineCommand<GlobalArgs, AppDeps>()` or by extending the `Deps` interface; `runMain` and `runCommand` check `deps` against the `$deps` type of the command they are given. `runCommand` does not take `deps` from a CLI that the Vite plugin recorded, and `assertDocMatch`'s example config takes `deps` for the examples it runs.

## 0.7.9

### Patch Changes

- 802cdc3: chore(deps): update dependency @inquirer/prompts to v8.8.1
- 93eba97: chore(deps): update typescript
- 5c0041d: chore(deps): update typescript

## 0.7.8

### Patch Changes

- 698d52f: Make the Vite plugin throw an error that names both entries when `politty()` is registered with two different entries in one Vitest project (also across the `vite` subpaths of different politty packages), or when the tsconfig lists politty content mappers with different `entry` options. The plugin used to keep one entry and ignore the other without a message. Use one tsconfig and one `test.projects` item per CLI.

## 0.7.7

### Patch Changes

- f422a25: Add a Vite plugin for Vitest (`politty/vite`, also `@politty/zod/vite`, `@politty/valibot/vite` and `@politty/zod-mini/vite`) so a command, the root or any subcommand, can be tested on its own with the global args, `setup` and `cleanup` of the real CLI. Enable it with `plugins: [politty({ tsconfig: "./tsconfig.json" })]` in `vitest.config.ts`. It loads the entry named by the `entry` option of the plugin, or by the `entry` option of the politty content mapper in the tsconfig when the plugin has none, in a `beforeAll` hook of each test file, with `runMain` recording its command and options instead of running. The hook runs after the test file is evaluated, so the `vi.mock` calls of the test file apply to the modules that the entry imports. `runCommand(command, argv)` then finds the command in the recorded tree, runs it through its real path, and applies the recorded `globalArgs`, `setup` and `cleanup` unless the test passes its own, so renaming or moving the command does not change the test.

## 0.7.6

### Patch Changes

- 6b6deed: chore(deps): update dependency @inquirer/prompts to v8.8.0

## 0.7.5

### Patch Changes

- ea7dc23: Add `gracefulShutdown` to `defineCommand` for commands that run until stopped, such as dev servers and file watchers. Under `runMain`, the first SIGINT or SIGTERM received while `run` is executing aborts the new `args.$signal` instead of interrupting the command, so `run` can shut down and return: the command then exits with code 0 and `cleanup` receives no error. A second signal interrupts as before. `args.$signal` is also aborted when any other command is interrupted. While an interrupt's own cleanup is running, the command no longer runs `cleanup` a second time when `run` settles, nor starts `setup` or `run` when the signal arrived before them.

## 0.7.4

### Patch Changes

- 028f127: Ship a TypeScript 7.1 content mapper that types `GlobalArgs` from the `globalArgs` schema passed to `runMain`, so commands defined with plain `defineCommand` see the global options without `createDefineCommand` or a hand-written `declare module`. Enable it with `"contentMappers": [{ "package": "politty", "extensions": [".politty"], "options": { "entry": "<module that calls runMain>" } }]` in `tsconfig.json` and type-check with `tsc --runExternalCode` (TypeScript 7.1+) or `tsrs --runExternalCode`. The mapper reads the entry with the JavaScript API of the `typescript` or `tsrs` package installed in the project; the `compiler` option picks one.
- 9619467: Fix a lone `-` after a value-taking option (`--out -`, `-o -`) not being read as its value. The option became `true` and failed type validation, and a global option such as `--out - sub` never reached the subcommand. `--out=-` and `--out -5` already worked; `--` is still not read as a value.

## 0.7.3

### Patch Changes

- 3b000ef: Export `loadEnvFiles` and `EnvFileNotFoundError`. `loadEnvFiles(globalArgs, { argv? })` loads the files that the `envFile` options of a `globalArgs` schema name on the command line (`argv` defaults to `process.argv.slice(2)`), so a CLI that forwards an unknown subcommand to a plugin can put the variables in the plugin's environment first. It reads no file when help or the version is requested, and a missing required file throws `EnvFileNotFoundError` without applying any file.

## 0.7.2

### Patch Changes

- 6c805c7: chore(deps): update dependency @types/node to v26.6.6
- 79ec66d: chore(deps): update dependency @inquirer/prompts to v8.7.5

## 0.7.1

### Patch Changes

- 541682b: Add `envFile` to `arg()` metadata for global options. The files a marked option names (`envFile: true`, or `"if-exists"` to skip a missing file) are loaded into `process.env` like Node.js `--env-file`, after `--help`/`--version` are recognized and before any `env` fallback is applied. A missing required file fails with a usage error (exit code 2); files given before and after a subcommand are all read, outer first, and the option's value lists all of them, and variables already set in the environment are kept.

## 0.7.0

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

## 0.6.3

### Patch Changes

- 75c31ef: Pass the validated global option values to the global `cleanup` hook as `globalArgs` when a run fails before the global effects have run (an unknown flag, an invalid value, a failed local validation). A `cleanup` that renders the error can now honor a global option such as `--json` without re-reading `process.argv`. Unknown flags are left out, a value that fails its own validation is dropped so the schema's default applies, a value filled in by the `prompt` resolver is kept, and `$source` reports where each value came from; `globalArgs` is `undefined` when a required global value is missing or when `setup` fails.

## 0.6.2

### Patch Changes

- 629342c: Add `unflatten` to receive related options as a nested object. Declare the options with dotted keys (`"config.serverPort"`, or kebab-case and camelCase keys with listed prefixes) and wrap the object schema: each key stays an ordinary option with its own `arg()` metadata, and only the validated value handed to `run` is nested. `effect` and `requiredPackages` now read a field's value at its nested path, and the groups of `globalArgs` and a command's args are merged key by key. `@politty/loculus` re-exports `unflatten` so that politty can find the nested path, and now requires `loculus` `^0.4.0`.

## 0.6.1

### Patch Changes

- 3cc227e: Read the value of a value-taking short option attached to it (`-c5`) or combined with other short options (`-ac5`, `-ac 5`), instead of reading every character as a boolean flag. `parseArgv` does this for the options in its new `valueFlags` option.

  Read combined short options that are all global, such as `-vq` or `-n5`, as global options before and after a subcommand. Before, they stopped subcommand detection before a subcommand and were dropped after it. Combined short options that mix global and command options are still read by the command. Dynamic completion reads combined short options the same way.

  Read a negative number after a global option (`-n -5`, `--name -5`, `-vn -5`) as its value, as the command's own options already do. Before, it stopped subcommand detection before a subcommand and left the option without a value after it. Dynamic completion reads it the same way.

## 0.6.0

### Minor Changes

- 4d16b88: Check the options given to a command group run without a subcommand before showing its help or running its `defaultSubCommand`. An invalid global option value, given as a flag or through its environment variable, now exits with 2 instead of printing the help, while a missing required global option still shows it. An unknown flag is rejected by a strict `unknownKeys` mode instead of being ignored. Other modes drop it with a warning (strip) or silently (passthrough) and then run the group as if it was not given, including its `defaultSubCommand`. A group without its own `args` reports flag-like tokens as unknown flags handled by the `globalArgs` schema's mode, instead of as unexpected positional arguments that left it printing nothing. A group never reads the token after an unknown flag as the flag's value: `cli --bogus value` reports `value` as an unknown subcommand like `cli value`, `cli --dry-rn deploy` does not run the `defaultSubCommand`, and `cli --bogus=value` drops the flag with its value.

### Patch Changes

- 5a69178: Stop the `prompt/inquirer` resolver from submitting an argument's help `placeholder` (e.g. `FILE`) as its value when the user presses Enter on an empty text prompt. The placeholder is no longer passed to inquirer as `default`, so empty input gives `""` as with the `prompt/clack` resolver. inquirer has no hint-only option, so the inquirer prompt no longer shows the placeholder.

## 0.5.2

### Patch Changes

- d807ec7: Fix argument parsing and dynamic completion for discriminated unions nested inside ordinary unions. Retain compatible sibling branches and preserve named/positional argument roles and aliases when combining completion layouts.

  Use shared discriminator selection when prompting for missing arguments.

## 0.5.1

### Patch Changes

- a5699d5: Support optional external packages with `requiredPackages` declarations, argument-dependent activation (including boolean-option and discriminator metadata), installation guidance in help, and deferred loading from the consuming project. Automatically detect npm, pnpm, Yarn, or Bun to generate installation guidance when no explicit command is supplied. Preserve transitive dependency and initialization errors.

## 0.5.0

### Minor Changes

- 11225cc: Exit with code 2 instead of 1 when the command line is invalid: an unknown flag or subcommand, an unexpected positional argument, or arguments that fail validation. `runMain` exits with it and `runCommand` reports it as `exitCode`, so scripts and agents can tell a mistyped invocation from a command that failed while running, which still exits with 1. Code that checks for exit code 1 after an invalid command line needs to accept 2.

## 0.4.3

### Patch Changes

- df72c50: Treat an argument that accepts only boolean values as a boolean flag: `z.literal(true)`, `z.literal(false)`, `z.literal([true, false])`, a union of those or of `z.boolean()` with them, and their valibot counterparts. They previously had an unknown type, so a union option that defines such a flag no longer matched `--flag` given without a value and failed with `Arguments match none of the accepted forms.`, `--flag=false` was not read as `false`, and help and generated docs showed the flag as `--flag <FLAG>`.

## 0.4.2

### Patch Changes

- 4bd43b9: Detect AI coding agents (Claude Code, Codex, Cursor, Gemini CLI, ...) following the vercel/detect-agent spec. Adds `detectAgent()` on a new `agent` subpath, a `runMain`/`runCommand` `agentHelp` option that prepends agent-only guidance to `--help` (and adds it to `--help-json`), `args.$agent` in `run`/`setup`/`cleanup`, and `agent` in the global `setup`/`cleanup` contexts. Set `POLITTY_NO_AGENT=1` to opt out.

## 0.4.1

### Patch Changes

- 1b39c2c: List the built-in `--help` / `--help-all` / `--help-json` / `--version` options after the command's own options in the text `--help` output

## 0.4.0

### Minor Changes

- 0e16d6d: Stop accepting a positional argument as a long option. Previously `--name=dev` or `--name dev` silently filled a positional `name` (also through its kebab-case form, such as `--output-file` for `outputFile`); it is now reported as an unknown flag, which fails under a strict schema and warns under the default strip mode, and the positional stays unset.
- 99dc9e6: Read and show union arguments with the definition of the variant that applies. When variants of a discriminated union or union define the same argument differently (a positional in one, an option or a named positional in another), argv is now read with the variant the discriminator selects, or for a union with the first option whose definitions fit the tokens, instead of the first variant's definition. A union whose options all fail to fit now fails with `Arguments match none of the accepted forms. See --help for the accepted forms.` instead of the validator's generic union error; with a `prompt` resolver, a union option the tokens fit apart from missing required arguments is still selected when it is the only one, so the resolver can fill them. A discriminated union fails with the same error when its discriminator is given in a role only another variant uses. `--target` is accepted only by variants that define it as an option, and a positional token is no longer assigned to an argument the selected variant defines as an option. Help, `--help-json`, and generated docs list such an argument under each variant with that variant's role; shell completion offers `--target` when any variant accepts it, and dynamic completion follows the selected variant.

### Patch Changes

- a81bd6a: Add `positional: { named: true }` to accept a positional argument as a long option too, such as `--name=-dev` for a value that starts with `-`. Help and generated docs list it once under arguments as `<name>, --name <NAME>`, shell completion also offers `--name`, and when it is given as a long option the next positional token fills the next positional argument.

## 0.3.1

### Patch Changes

- 70e40ab: Show positional arguments and their descriptions in an `Arguments:` section of the text `--help` output, grouping union-variant-specific positionals under the same labels as options
- 32163de: fix(deps): update dependency yaml to ^2.9.1
- 3a2542c: chore(deps): update dependency @types/node to v25.9.7

## 0.3.0

### Minor Changes

- 33f8783: **Breaking change:** A field's `cliName` (its kebab-case name) or any long alias (`alias`/`hiddenAlias` entries longer than one character) can no longer be `help`, `help-all`, `help-json`, or `version`. These long flags are always intercepted by `parseArgs`/`scanForSubcommand` before schema parsing, regardless of which field produced the name, so an unguarded collision silently made that field unreachable. For a command's own `args` schema: `parseArgs()` now throws a `ReservedAliasError` for this collision; `runCommand()` catches it into `{ success: false, error }` instead of throwing; `runMain()` reports it and exits with a non-zero code instead of returning at all; and the explicit `validateCommand()` collects it into `{ valid: false, errors }` without throwing. For a `globalArgs` schema, `runCommand()`/`runMain()` validate it before entering the try/catch (or exit path) that produces those results, so a collision there becomes a rejected promise from `runCommand()`/`runMain()` itself instead (both are `async`, so the throw surfaces as promise rejection, not a synchronous throw at the call site). Unlike the existing reservation of the short aliases `-h`/`-H`, this has no `overrideBuiltinAlias: true` opt-in: the long flag is always resolved as the built-in before any field is consulted, so an override would only suppress the error without making the field reachable. Rename the colliding field or alias instead.

### Patch Changes

- ae9179c: Added a `--help-json` flag and a `generateHelpData(command, options?)` function that produce a structured, JSON-serializable representation of a command's help (name, description, positionals, options, discriminated-union/union variants, global options, examples, notes, and the full recursive subcommand tree — except legacy subcommands registered without `lazy()`, which appear only as `{ name, unresolved: true }` since no synchronous metadata is available for them), for tools that want to consume a CLI's help programmatically instead of parsing the formatted `--help` text. `extractFields`/`generateDoc` already exposed command metadata, but neither produced a JSON-safe DTO (both carry schema objects and callbacks that don't survive `JSON.stringify`) nor resolved the whole subcommand tree in one call.

## 0.2.5

### Patch Changes

- 6df1552: Fix the docs/help usage line rendering `<command>` (required) instead of `[command]` (optional) for a command group that has `defaultSubCommand` set but no `run`. `renderUsage()` (docs generator) and `renderUsageLine()` (CLI `--help`) both decided between `[command]` and `<command>` based solely on `command.run`, so a group that dispatches to its `defaultSubCommand` when invoked bare was documented as requiring an explicit subcommand even though it isn't. Both now also treat `defaultSubCommand` as "invocable without an explicit subcommand".

## 0.2.4

### Patch Changes

- 1e69ff0: Add a `defaultSubCommand` option to `defineCommand` for command groups that have `subCommands` but no `run`. When set to the name of a registered subcommand (checked at compile time — an unknown key is a type error), invoking the group with no subcommand specified runs that subcommand instead of showing help, correctly inheriting the parent's `globalArgs` values and `precedingArgs` (unlike a hand-rolled `runCommand(defaultCmd, [])` call, which would discard them). This exists for CLI plugin dispatch: `onUnknownSubcommand` skips any command that defines `run` (its first positional is a real argument, not a plugin target) — `defaultSubCommand` lets a group fall back to a runnable subcommand without exempting itself from plugin dispatch. Defining both `run` and `defaultSubCommand` on the same command, or pointing `defaultSubCommand` at a name that isn't a `subCommands` key, is now a validation error (`validateCommand()`, and a new throwing `validateDefaultSubCommand()`).

## 0.2.3

### Patch Changes

- 60f0d00: chore(deps): update pnpm to v12

## 0.2.2

### Patch Changes

- 783dcc9: Boolean-typed fields now accept the same literal set as Go's `strconv.ParseBool` (`1`/`t`/`T`/`TRUE`/`true`/`True` for true, `0`/`f`/`F`/`FALSE`/`false`/`False` for false) for both `--flag=value` CLI syntax and `env` fallbacks, matching the convention used by Docker, kubectl, Terraform, and GitHub Actions' `RUNNER_DEBUG`. Previously `env` fallbacks applied no coercion at all (a boolean field reading `env: "RUNNER_DEBUG"` would receive the raw string `"1"` and fail validation), and `--flag=value` only recognized `"true"`/`"false"`. Values outside this set are still passed through unchanged so validation reports the invalid input instead of silently guessing.

## 0.2.1

### Patch Changes

- f01148c: Fix `createLogCollector` (used by `executeExamples`/`assertDocMatch`) to also capture output written directly via `process.stdout.write` / `process.stderr.write`, not just `console.*` calls. Previously, a command that printed its primary output with `process.stdout.write` instead of `console.log` was invisible to `examples` verification — that output passed straight through to the real stdout and never showed up in the captured logs.

## 0.2.0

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
- 791cfb8: Fix the zod adapter to recurse through `pipe` wrapper nodes (`.transform()`/`.refine()`), not just `optional`/`nullable`/`default`, in three places:

  - `extractDefaultValue` and `extractDescription`: a default or description declared before a transform pipe (e.g. `z.string().default("hello").transform((s) => s.toUpperCase())`) was silently dropped from `ResolvedFieldMeta`, even though the default itself was applied correctly at parse time — producing an internally inconsistent `required: false` with no visible default in help text and generated docs.
  - `getArgMeta`: `arg()` metadata (alias, description, etc.) registered on a schema that is then wrapped in `.default()`/`.optional()`/`.nullable()` and piped through a transform (e.g. `arg(z.string().default("info"), { alias: "L" }).transform(...)`) was silently dropped, since only the outer pipe and the fully-unwrapped inner schema were checked, skipping the intermediate wrapper the metadata was registered on.

## 0.1.2

### Patch Changes

- 45e4ca2: Add `args.$invocation` to expose the CLI name (or alias) a command's `run()` was actually invoked with: `{ name }` when invoked by its canonical name (or run directly, with no subcommand routing involved), or `{ name, aliasFor }` when `name` is one of the command's `aliases` and `aliasFor` is the canonical name it resolves to. This lets `run()` tell which alias was used without hard-coding alias strings to detect the "was this an alias at all" case (`if (args.$invocation?.aliasFor)`).
- 9ca2435: `validateCommand()` now flags a subcommand registered under a `subCommands` key that differs from its own `name` (e.g. `subCommands: { foo: installCommand }` where `installCommand.name === "install"`) as a new `subcommand_key_name_mismatch` error. Routing, help text, shell completion, and `args.$invocation` all key off the registration key rather than the subcommand's own `name`, so a mismatch silently produces a canonical name that disagrees with the command's own declared name. This check only runs when `validateCommand()` is explicitly called (it is opt-in, like the rest of `validateCommand`'s checks) — it does not change runtime behavior.

## 0.1.1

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

## 0.1.0

### Minor Changes

- 1ce9b90: Split the repository into a pnpm workspace of three packages:

  - `@politty/core` (private): the validator-agnostic framework — parser, runner, help, completion, docs, skill, and prompt layers. It is never published; adapter packages bundle it at build time.
  - `@politty/zod` (new): the user-facing package for building politty CLIs with zod v4 schemas. It registers the zod validator adapter on import, re-exports the full core API, and ships the `politty` bin.
  - `politty`: now a compatibility alias of `@politty/zod`. Runtime modules re-export `@politty/zod` (so mixing the two packages in one process shares a single adapter registry and arg-metadata store), every existing subpath export (`politty/docs`, `politty/completion`, `politty/skill`, `politty/prompt`, `politty/prompt/clack`, `politty/prompt/inquirer`, `politty/augment`, `politty/compile-cache`) and the `politty` bin keep working, and `declare module "politty"` GlobalArgs augmentation still merges. No API changes for existing users.

### Patch Changes

- 20e0eca: Fix `generate-shim` baking a fixed import specifier into the shims it writes.

  The generated bin shim enables the Node.js compile cache by importing `enableCompileCache`, and that import specifier was hard-coded with no way to change it. A CLI depending on this package could not resolve the hard-coded one from its own package, so the shim's `catch` swallowed the failure and the CLI ran with the compile cache permanently disabled — silently, since the shim is designed to degrade rather than fail.

  Each package now generates shims that import from its own `compile-cache` subpath. Reaching the generator at all — through the package's `politty` bin or through an import of it — means that package is installed in the host, so the specifier resolves from the shim that lands there.

  Regenerating an existing shim picks the corrected specifier up, including shims generated before the workspace split — the overwrite marker is unchanged.

  New `--compile-cache-specifier` flag (`compileCacheSpecifier` option) overrides it for setups where the cache helper is reached some other way, such as a re-export from your own package. `generate-shim` now also reports the specifier it used, and `generateCompileCacheShim` returns it as `compileCacheSpecifier` on each result.

- ac7e85a: Add `@politty/valibot`: politty with valibot schemas. The new package exposes the same API surface as `@politty/zod` (`defineCommand`, `arg`, `runMain`, docs/completion/skill/prompt subpaths, and the `politty` bin) backed by a valibot validator adapter, and its published build never loads zod. Field metadata is read from `arg()` as well as valibot's `v.description()` / `v.metadata()` pipe actions.

  Supporting this, `@politty/core`'s public types now constrain schemas through the Standard Schema interface, and each adapter package re-pins the schema-taking API (`ArgsSchema`, `defineCommand`, `createDefineCommand`, `arg`) to its own library's schema type — `@politty/zod` keeps politty's historical zod-typed surface, so existing `politty` / `@politty/zod` users are unaffected, and a schema from the wrong library is now a type error instead of a runtime failure.

  Also fixes two things about wrapped args schemas, in both adapters:

  - Field extraction now unwraps the wrapper. A defaulted wrapper keeps an object output type, so `z.object({...}).default({...})` (and the valibot equivalent) type-checks as an args schema, but extraction fell through to its fallback and returned zero fields — positionals were rejected as "Unexpected positional argument" and help, docs, and completion came out empty for the whole command.
  - Unknown-keys detection unwraps too: `z.strictObject({...}).optional()` (or a top-level `.transform()` pipe) reported `strip`, so unknown CLI flags were warned-and-ignored while validation enforced the inner object's strict behavior.

  In `@politty/valibot`, type detection for the `unknown`-based coercion pipe now finds the pipe wherever composition puts it. Because `v.pipe` spreads its base schema, piping a wrapper leaves the pipe on the wrapper node while the `unknown` it wraps has none, so `v.pipe(v.optional(v.unknown()), v.transform(Number), v.number())` was reported as an `unknown` field in help, prompts, and completion instead of a number.

  Published packages no longer ship `.js` files pointing at source maps that were excluded from the tarball — map emit is off now, so `dist/**/*.js` has no dangling `sourceMappingURL`.

  Every published tarball now carries the MIT `LICENSE` alongside the README. `prepublishOnly` copied only `README.md` from the repo root, so the license text the `"license": "MIT"` field refers to was absent from the package itself.

  Docs generation now identifies a schema by its Standard Schema `~standard` marker instead of probing for zod's `safeParse` method. The old probe misread the shorthand `rootDoc.globalOptions` form when one of its options happened to be named `args`, because valibot schemas expose no `safeParse` — generating docs for such a config crashed.
