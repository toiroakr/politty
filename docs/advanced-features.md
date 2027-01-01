# Advanced Features

## Subcommands

politty supports Git-style subcommands that can be infinitely nested or lazily loaded.

### Defining Subcommands

Use the `subCommands` property in `defineCommand`.

```typescript
const init = defineCommand({
  name: "init",
  run: () => console.log("Initializing..."),
});

const build = defineCommand({
  name: "build",
  run: () => console.log("Building..."),
});

const cli = defineCommand({
  name: "app",
  subCommands: {
    init,
    build,
  },
});
```

### Lazy Loading

For large CLIs, you can lazy-load subcommands to reduce startup time. Instead of directly importing commands, provide an async function that uses dynamic import (`import()`).

> **Note**: To benefit from lazy loading, you must use dynamic import (`import()`).
> Static imports at the top of the file (`import { ... } from "..."`) resolve modules immediately when the file is loaded, so they won't be lazily loaded.

```typescript
// ❌ Static import - resolves immediately when file is loaded
import { heavyCommand } from "./commands/heavy.js";

const cli = defineCommand({
  subCommands: {
    // heavyCommand is already loaded
    heavy: async () => heavyCommand,
  },
});
```

```typescript
// ✅ Dynamic import - loads only when subcommand is executed
const cli = defineCommand({
  subCommands: {
    heavy: async () => {
      const { heavyCommand } = await import("./commands/heavy.js");
      return heavyCommand;
    },
  },
});
```

Help calls the loader functions of the subcommands it describes. `--help` loads the direct subcommands of the command it shows, so their descriptions appear in the `Commands:` list; `--help-all` and `--help-json` load every level, so options and nested subcommands appear too. A loader that throws is skipped and its subcommand is listed by name only, and a subcommand whose name starts with `__` (hidden from help) is never loaded. Aliases of a command returned by a loader function are not listed, because routing cannot resolve them (see the note under [Command Aliases](#command-aliases)). A subcommand registered with `lazy(meta, load)` is described from `meta` and is not loaded by help.

See `playground/21-lazy-subcommands.ts` for a complete example.

### Optional External Packages

Declare `requiredPackages` on a command to load a package before its `setup` and `run` hooks. The package is resolved only when the command executes. If it is missing, politty returns a failed result with its name and the installation command; `runMain` prints the error and exits with a nonzero status. Packages are never installed automatically.

```typescript
import { arg, defineCommand, loadPackage, runMain } from "politty";
import { z } from "zod";

const studioPackage = {
  name: "@lines-db/studio",
};

const studio = defineCommand({
  name: "studio",
  requiredPackages: [studioPackage],
  args: z.object({ file: arg(z.string(), { positional: true }) }),
  run: async (args) => {
    const module = await loadPackage<{ start: (file: string) => Promise<void> }>(studioPackage);
    await module.start(args.file);
  },
});

const cli = defineCommand({
  name: "lines-db",
  subCommands: { studio },
});

runMain(cli);
```

Omit `install` to automatically generate a development-dependency installation command. politty searches from the package resolution base upward, checking `package.json`’s supported `packageManager` declaration before lockfiles at each directory. It supports npm, pnpm, Yarn, and Bun, and falls back to `npm install -D` when none is detected. An explicit `install` always takes precedence. When multiple lockfiles coexist without a supported declaration, pnpm takes precedence, then Bun, Yarn, and npm. Help (including JSON help) and missing-package errors show the same generated command. Detection does not invoke a package manager or install anything.

By default, packages are resolved from the current working directory, so dependencies installed in the consuming project are found. Set `from: import.meta.url` (or another absolute module URL) to resolve relative to a specific CLI module instead. Import-only package exports are supported. Resolution uses the standard `node` and `import` export conditions; custom Node conditions (such as `--conditions=development`) and custom module loaders are not supported. Packages must expose an entry point under the standard conditions. A missing dependency inside an installed package, a broken entry point, or an initialization error retains its original error.

Attach `requiredPackages` directly to a boolean option. Its packages load before setup and execution only when the validated value is `true`, including values supplied by defaults or environment variables. Help shows the package requirements beside the option without loading them.

```typescript
const uiPackage = {
  name: "@vitest/ui",
};

const test = defineCommand({
  name: "test",
  args: z.object({
    ui: arg(z.boolean().default(false), { negation: true, requiredPackages: [uiPackage] }),
  }),
  run: async (args) => {
    if (args.ui) {
      const module = await loadPackage<{ start: () => Promise<void> }>(uiPackage);
      await module.start();
    } else {
      await runTests();
    }
  },
});
```

Here, `test` and `test --no-ui` work without the UI package, while `test --ui` loads it. Calls to `loadPackage` use Node's module cache, so a package loaded by `requiredPackages` is not initialized again by the run hook. Its generic type describes the module namespace; omit it to receive `unknown`.

Argument-level `requiredPackages` is supported for boolean fields and discriminators. For conditions involving several arguments or non-boolean values, use command-level `requiredPackages` with a `when` predicate receiving the validated arguments. A requirement’s `description` can explain that condition in help.

Declare packages on a discriminator value to require them only for that branch:

```typescript
const test = defineCommand({
  name: "test",
  args: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("tests") }),
    z.object({
      mode: arg(z.literal("ui"), { requiredPackages: [{ name: "@vitest/ui" }] }),
    }),
  ]),
  run: (args) => console.log(args.mode),
});
```

`test --mode tests` needs no UI package; `test --mode ui` loads it before setup and execution. Help lists requirements under the corresponding branch, and JSON help includes them on that variant. Other non-boolean fields do not accept argument-level package requirements.

For a whole command supplied by an external package, put unconditional requirements on the synchronous metadata passed to `lazy()`:

```typescript
import { lazy, type AnyCommand } from "politty";

const cli = defineCommand({
  name: "lines-db",
  subCommands: {
    studio: lazy(
      defineCommand({
        name: "studio",
        requiredPackages: [studioPackage],
        args: z.object({ file: arg(z.string(), { positional: true }) }),
      }),
      async () => (await loadPackage<{ command: AnyCommand }>(studioPackage)).command,
    ),
  },
});
```

Unconditional requirements are loaded before the lazy loader runs. Conditional requirements belong on the runnable command, where validated arguments are available. Provide the complete help and argument definitions in the metadata: `studio --help`, `--help-all`, and `--help-json` use it without calling the loader. Validation and documentation generation also use this synchronous metadata for commands with requirements, without invoking their loaders. Root help lists each subcommand's requirements, and JSON help includes each requirement's `name`, `install`, and optional `description`.

### Nested Subcommands

Subcommands can have their own `subCommands`.

```typescript
const remoteAdd = defineCommand({ name: "add" /* ... */ });
const remoteRemove = defineCommand({ name: "remove" /* ... */ });

const remote = defineCommand({
  name: "remote",
  subCommands: {
    add: remoteAdd,
    rm: remoteRemove,
  },
});

const cli = defineCommand({
  subCommands: { remote },
});
```

```bash
$ my-cli remote add origin https://github.com/...
```

### Command Aliases

Subcommands can define `aliases` to allow invocation by alternative names. Aliases are displayed in help output and shell completions.

```typescript
const install = defineCommand({
  name: "install",
  description: "Install packages",
  aliases: ["i", "add"],
  run: () => console.log("Installing..."),
});

const cli = defineCommand({
  name: "pkg",
  subCommands: { install },
});
```

```bash
$ pkg install lodash   # canonical name
$ pkg i lodash         # alias
$ pkg add lodash       # alias
```

Alias names must start with an alphanumeric character and contain only alphanumeric characters, hyphens, or underscores. Aliases must not conflict with other subcommand names or aliases at the same level.

> **Note**: Aliases require synchronous metadata, so they work with eagerly-defined commands and `lazy(meta, load)` subcommands. Legacy async subcommand functions (`async () => ...`) do not expose metadata synchronously, so aliases defined on the returned command won't be recognized for parsing, help, or completion. Use `lazy()` for alias-enabled lazy subcommands.

#### Knowing which name `run` was invoked with

`args.$invocation` reports the name actually typed on the CLI to reach the running command, and — only when that name was an alias — the canonical name it resolves to:

```typescript
const install = defineCommand({
  name: "install",
  aliases: ["i", "add"],
  run: (args) => {
    // $pkg install lodash  -> { name: "install" }
    // $pkg i lodash        -> { name: "i", aliasFor: "install" }
    if (args.$invocation?.aliasFor) {
      console.log(`invoked via alias "${args.$invocation.name}"`);
    }
  },
});
```

`args.$invocation.aliasFor` is `undefined` when the command was reached by its canonical name (or run directly, with no subcommand routing involved), so `if (args.$invocation?.aliasFor)` is the idiomatic way to check "was this an alias" without hard-coding alias strings. Branching on a _specific_ alias still requires comparing `args.$invocation.name` against one of the strings in `aliases`.

See `playground/26-command-alias` for a complete example.

## Global Options

Options every subcommand accepts go in the `globalArgs` schema you pass to `runMain`. They can appear before or after the subcommand name, show up under "Global Options" in help, and are merged into the `args` each command's `run` receives:

```typescript
import { arg, defineCommand, runMain } from "politty";
import { z } from "zod";
import { buildCommand } from "./commands/build.js";

const cli = defineCommand({ name: "my-app", subCommands: { build: buildCommand } });

runMain(cli, {
  globalArgs: z.object({
    verbose: arg(z.boolean().default(false), { alias: "v" }),
  }),
});
```

### Typing global options in commands

`args.verbose` exists at run time, but TypeScript only knows about it if one of the following tells it:

- **The content mapper (TypeScript 7.1+)** derives the type from the `runMain` call itself, so commands use plain `defineCommand` and nothing restates the schema. See below.
- **`createDefineCommand<T>()`** returns a `defineCommand` bound to the global args type `T`, such as `createDefineCommand<z.infer<typeof globalArgsSchema>>()`. Commands must be defined with that function.
- **Declaration merging** extends the `GlobalArgs` interface for every `defineCommand`: `declare module "politty" { interface GlobalArgs { verbose: boolean } }`.

### Deriving `GlobalArgs` from `runMain` (content mapper)

Each politty package (`politty`, `@politty/zod`, `@politty/valibot`, `@politty/zod-mini`, `@politty/standard`) ships a TypeScript content mapper. It reads the `runMain(command, { globalArgs, deps })` call in your CLI's entry module and augments `GlobalArgs` with the schema's output type, and `Deps` with the type of `deps`, so every `defineCommand` sees the global options and `args.$deps` without `createDefineCommand` or a hand-written `declare module`. Either option alone is enough, and an entry that sets neither is left alone. Enable it in `tsconfig.json` for the package you import from, and name the module that calls `runMain` with the `entry` option, relative to `tsconfig.json`:

```jsonc
{
  "compilerOptions": {/* ... */},
  "contentMappers": [{ "package": "politty", "options": { "entry": "./src/cli.ts" } }],
}
```

Type-check with `--runExternalCode`, using TypeScript 7.1 or later (`tsc`) or [tsrs](https://github.com/oxc-project/tsrs), its Rust port (`tsrs`); both run content mappers. Without the flag they report error TS18068. Editors start the mapper only after you trust the folder. TypeScript older than 7.1 ignores `contentMappers`, and then the global options are not part of `args`' type. The 7.1 beta and the `tsrs` builds based on it do not read the mapper's file extension from the politty package: upgrade (`npm i -D typescript@latest` or `tsrs@latest`), or add `"extensions": [".politty"]` to the `contentMappers` entry.

The mapper reads the entry with the TypeScript 7.1 JavaScript API, from the `typescript` or `tsrs` package installed in the project, whichever it finds first. Name one with the `compiler` option (`"typescript"` or `"tsrs"`) to use it even when both are installed.

The mapper does not run your code. It parses the entry and copies what the type needs:

- It looks for `runMain` imported from any module and called with an options object (inline, or a `const` declared at the top level of the entry) whose `globalArgs` or `deps` property it can read. A property is not read when a spread (`...rest`), computed key (`[key]: value`), or method or accessor may set it, so `runMain(cli, { deps: realDeps, ...rest })` and `runMain(cli, { ...base, deps: realDeps })` cannot be read: the spread may carry `globalArgs` or replace `deps`, and the mapper would otherwise skip it without a word. A call that sets neither (`runMain(cli)`) has nothing to derive and is left alone. A call whose options it cannot read is skipped when another call sets one, and reported otherwise. When the entry calls `runMain` more than once, the first call that sets one it can read counts.
- It copies the `globalArgs` and `deps` expressions, along with the top-level imports and declarations they reference, into the `global-args.politty` file inside the politty package, and lets TypeScript infer the types there. Only top-level declarations are copied, so declare what they use at the top level of the entry (or in a module it imports); a name declared inside the function that calls `runMain` is reported as a problem. When the schema's output is a union (`z.union`, `z.discriminatedUnion`, ...), `GlobalArgs` gets one object type in its place, since an interface cannot extend a union: keys every member has, and none marks optional, stay required, the others become optional, and each value is the union of the members' values, so `args` does not narrow by a discriminant. `Deps` follows the same rule when `deps` is a union, and stays empty when `deps` is not an object type (`unknown`, a primitive), which an interface cannot extend. Imports of your project's files, however you write them (relative, `#` imports, tsconfig `paths`), are resolved with your compiler options and rewritten to absolute paths. Package imports such as `zod` are copied as written when they resolve to the same file from the politty package, and are otherwise rewritten to the absolute path of the file your entry resolves them to. Static imports resolve the way Node loads the entry (ESM or CommonJS, by its extension or its package's `type`), so `import` and `require` conditions of `#` imports and package `exports` pick the same target as in the entry.

Write `deps` so that it still type-checks where the mapper copies it:

- Give the parameters of a callback in `deps` a type, or put the value in a variable that has one. `runMain` gives the callback in `runMain(cli, { deps: { fetchUser: async (id) => ... } })` its parameter type from the command's `Deps`, which is lost in the copy: `id` becomes `any` and `global-args.politty` reports TS7006. `deps: { fetchUser: async (id: string) => ... }`, or `const realDeps: AppDeps = { fetchUser: async (id) => ... }` passed as `deps: realDeps`, keeps the type.
- Do not give the value you pass as `deps` the type `Deps` itself (`const realDeps: Deps = ...`). The mapper derives `Deps` from that value, so `Deps` would extend itself (TS2310). Declare `Deps` by hand or let the mapper derive it, not both.
- Define a class with `private` or `protected` members that `deps` uses in a module the entry imports, not in the entry. A copy of the class is a different type from the original, so `runMain(cli, { deps })` reports that `{ db: Db }` is not assignable to the derived `Deps`; an imported class is not copied.

Problems the mapper finds (a missing `entry` option, no `typescript` or `tsrs` to read the entry with, an entry it cannot read, an entry with no `runMain` call, a `runMain` call whose `globalArgs` or `deps` it cannot read, or a `globalArgs` or `deps` that uses a name declared inside a function; the message names the entry), and type errors in the copied code, are reported against `global-args.politty`.

## Injecting Dependencies

Pass what your commands depend on (API client factories, a clock, a file system) to `runMain` as `deps`. Every command receives the same value as `args.$deps` in `run`, `setup` and `cleanup`, and global effects receive it in their `args`. politty never reads it. Tests then pass fakes to `runCommand` instead of replacing modules (see [Passing Fakes to a Command](./recipes.md#passing-fakes-to-a-command)).

```typescript
import { arg, createDefineCommand, runMain, type GlobalArgs } from "politty";
import { z } from "zod";

type AppDeps = { fetchUser: (id: string) => Promise<{ name: string }> };

const defineAppCommand = createDefineCommand<GlobalArgs, AppDeps>();

export const show = defineAppCommand({
  name: "show",
  args: z.object({ id: arg(z.string(), { positional: true }) }),
  run: async (args) => {
    if (!args.$deps) throw new Error("No deps were given");
    const user = await args.$deps.fetchUser(args.id);
    console.log(user.name);
  },
});

runMain(defineAppCommand({ name: "my-app", subCommands: { show } }), {
  deps: {
    fetchUser: async (id) => {
      const response = await fetch(`https://example.com/users/${id}`);
      return (await response.json()) as { name: string };
    },
  },
});
```

`args.$deps` is `undefined` when no `deps` is given, and its type says so, like the other `$` helpers. It is non-enumerable like `$agent`, so a spread copy of `args` (`{ ...args }`) does not carry it.

politty hands `deps` over as it is and never reads it, so a dependency can be loaded when a command first uses it. A getter runs only when a command reads `args.$deps.client`, and a function can import its module on the first call:

```typescript
let client: Promise<typeof import("./client.js")> | undefined;

runMain(cli, {
  deps: {
    // ./client.js loads when a command first calls this, not at startup
    fetchUser: async (id: string) => (await (client ??= import("./client.js"))).fetchUser(id),
  },
});
```

Import the module that builds the real dependencies with `import()` (or inside a getter) rather than a static `import`, which runs when the entry loads.

### Typing `args.$deps`

- **`createDefineCommand<G, D>()`** binds `D` as the type of `args.$deps`, as in the example above. Its first type argument is the global args type; with the [content mapper](#deriving-globalargs-from-runmain-content-mapper), pass `GlobalArgs` there to keep the derived global options.
- **Declaration merging** extends the `Deps` interface for every `defineCommand`: `declare module "politty" { interface Deps { fetchUser: (id: string) => Promise<{ name: string }> } }`.
- **The content mapper (TypeScript 7.1+)** derives `Deps` from the `deps` in the `runMain` call, so commands use plain `defineCommand` and nothing restates the type. See [Deriving `GlobalArgs` from `runMain`](#deriving-globalargs-from-runmain-content-mapper).

`runMain` and `runCommand` check `deps` against the `args.$deps` type of the command they are given. A command is also checked when its parent is defined: the parent's `args.$deps` type must be assignable to the one each subcommand needs, or `subCommands` is a type error that names both (`SubCommandNeedsDeps<{ now: () => number }, Deps>`: the subcommand needs `{ now }`, the parent declares `Deps`). Define the root command with the same factory as its subcommands, extend `Deps`, or let the content mapper derive it. A subcommand from plain `defineCommand` needs the `Deps` interface, so it fits any parent whose `args.$deps` type is assignable to `Deps`. A lazy subcommand is checked too: `lazy(meta, load)` against both `meta` and the command `load` returns, and an async loader that returns one of several commands against each of them. A command typed `AnyCommand` (including a loader written as `() => Promise<AnyCommand>`) and a call that names its result type (`runCommand<R>(...)`) skip the check.

## AI Coding Agents

Coding agents (Claude Code, Codex, Cursor, Gemini CLI, ...) run CLIs as often as humans do, but want different things from them. politty detects them from the environment so a CLI can tell agents things humans don't need, and switch defaults for them.

### Agent-only help

`agentHelp` is prepended to `--help` / `--help-all` output (and to the help shown for a missing or unknown subcommand) only when an agent is detected. It is Markdown, rendered the same way as `notes`:

```typescript
runMain(cli, {
  agentHelp: [
    "**AGENTS:** Pass `--json` and parse stdout instead of the table output.",
    "Use `--help-json` for machine-readable help of a single command.",
  ].join("\n"),
});
```

Pass a function to vary it per agent or command; return `undefined` to show nothing:

```typescript
runMain(cli, {
  agentHelp: ({ agent, commandPath }) =>
    commandPath.length === 0
      ? `Detected ${agent.id}. Run \`my-cli search <task>\` first.`
      : undefined,
});
```

`--help-json` carries the same text (raw Markdown) as its `agentHelp` field.

### Knowing whether an agent is running the command

The detected agent is available as `args.$agent` in `run`, `setup` and `cleanup` (non-enumerable, like `$source`/`$invocation`), and as `agent` in the global `setup`/`cleanup` contexts. Both are `undefined` when no agent is detected:

```typescript
const list = defineCommand({
  name: "list",
  args: z.object({ json: arg(z.boolean().optional()) }),
  run: (args) => {
    const json = args.json ?? args.$agent !== undefined;
    // ...
  },
});

runMain(cli, {
  setup: ({ agent }) => {
    telemetry.setAttribute("cli.agent", agent?.id ?? "none");
  },
});
```

Outside a command, call `detectAgent()` from the `agent` subpath (e.g. `politty/agent`) directly. See [`detectAgent`](./api-reference.md#detectagent) for how agents are detected.

## Complex Schemas

### Discriminated Union (Mutually Exclusive Options)

Use `z.discriminatedUnion` to create mutually exclusive argument sets. This is ideal for commands where a "mode" argument determines which other arguments are valid (and required).

```typescript
const args = z
  .discriminatedUnion("mode", [
    // Mode 1: File input
    z
      .object({
        mode: z.literal("file"),
        path: arg(z.string(), { description: "Input file path" }),
      })
      .describe("Input from file"),
    // Mode 2: URL input
    z
      .object({
        mode: z.literal("url"),
        url: arg(z.string().url(), { description: "Input URL" }),
        method: arg(z.enum(["GET", "POST"]).default("GET")),
      })
      .describe("Input from URL"),
  ])
  .describe("Input mode");

const command = defineCommand({
  args,
  run: (args) => {
    if (args.mode === "file") {
      // args.path is valid here
      console.log("Reading file:", args.path);
    } else {
      // args.url is valid here
      console.log("Fetching URL:", args.url);
    }
  },
});
```

#### Setting Descriptions

- **`.describe()` on the entire discriminatedUnion**: Used as the description for the discriminator field (`--mode` in this example)
- **`.describe()` on each variant**: Displayed in the help message for each variant's section

Help text is automatically grouped by variant:

```
Options:
  --mode <file|url>           Input mode

When mode=file: Input from file
    --path <PATH>             Input file path (required)

When mode=url: Input from URL
    --url <URL>               Input URL (required)
    --method <METHOD>         (default: "GET")
```

#### Defining an Argument Differently per Variant

Each variant may define the same argument with its own role. The command line is read with the definitions of the variant the discriminator selects, so `--target` is accepted only by variants that define it as an option (or as a positional with `{ named: true }`), and a positional token fills it only in variants that define it as positional.

```typescript
const args = z.discriminatedUnion("action", [
  z.object({ action: z.literal("deploy"), target: arg(z.string(), { positional: true }) }),
  z.object({ action: z.literal("rollback"), target: arg(z.string()) }),
]);
```

```bash
$ my-cli --action deploy prod          # target = "prod"
$ my-cli --action rollback --target v1 # target = "v1"
$ my-cli --action deploy --target prod # rejected: deploy does not accept --target
```

Help and generated docs list such an argument under each variant with that variant's role. For a `z.union` without a discriminator, the command line is read with the first option whose definitions fit the given tokens: every option is one it accepts, no positional token is left over, and its required arguments are present. When no option fits, the command fails with `Arguments match none of the accepted forms. See --help for the accepted forms.` A discriminated union fails with the same error when the discriminator is given in a role that only another variant uses (for example `--action rollback` while `rollback` takes `action` as a positional), instead of reading the rest of the line with a mix of both variants' definitions.

After validation, a `z.union` runs `effect` callbacks, loads `requiredPackages` and merges nested object values with the fields of the option that accepted the arguments. When options define a same-named field with different `effect`, `requiredPackages` or nested paths (or only some options define a field with an `effect` or `requiredPackages`), politty validates each option on its own, in order, to find that option, so transforms and refinements of those options run again.

### Intersection (Schema Composition)

Use `.and()` or `z.intersection()` to combine schemas and reuse common options.

```typescript
const sharedOptions = z.object({
  verbose: arg(z.boolean().default(false), { alias: "v" }),
  json: arg(z.boolean().default(false)),
});

const command = defineCommand({
  args: sharedOptions.and(
    z.object({
      input: arg(z.string(), { positional: true }),
    }),
  ),
  run: (args) => {
    // args has verbose, json, and input
  },
});
```

## Transformations

Use Zod's `transform` to process arguments before they reach the handler.

```typescript
args: z.object({
  // Convert comma-separated string to array
  tags: arg(
    z.string().transform((val) => val.split(",")),
    { description: "Comma-separated tags" },
  ),
});
```

## Appendix: Extending Zod Global Registry

Normally, metadata is managed through the `arg()` function, but you can also extend Zod's global type definition to store metadata directly in `_def`.

### Using Zod `.meta()`

By importing `politty/augment`, you can use Zod's standard `.meta()` method to define argument metadata. This allows for cleaner definitions without the `arg()` helper.

```typescript
import "politty/augment"; // Required: Enable .meta() type extension (TypeScript only)
import { z } from "zod";
import { defineCommand } from "politty";

const command = defineCommand({
  args: z.object({
    name: z.string().meta({
      positional: true,
      description: "User name",
    }),
    verbose: z.boolean().meta({
      alias: "v",
      description: "Verbose mode",
    }),
  }),
  run: (args) => {
    // ...
  },
});
```

This feature is implemented by extending Zod's `GlobalMeta` interface.
