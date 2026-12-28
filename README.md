# politty

**politty** is a lightweight, type-safe CLI framework for Node.js built on **Zod v4**.

From simple scripts to complex CLI tools with subcommands, validation, and auto-generated help, you can build them all with a developer-friendly API.

## Features

- **Zod Native**: Use Zod schemas directly for argument definition and validation
- **Type Safety**: Full TypeScript support with automatic type inference for parsed arguments
- **Flexible Argument Definition**: Support for positional arguments, flags, aliases, arrays, and environment variable fallbacks
- **Subcommands**: Build Git-style nested subcommands (with lazy loading and alias support)
- **Lifecycle Management**: Guaranteed `setup` → `run` → `cleanup` execution order
- **Signal Handling**: Proper SIGINT/SIGTERM/SIGHUP handling with guaranteed cleanup execution
- **Auto Help Generation**: Automatically generate help text from definitions, plus a `--help-json` flag for structured (JSON) help
- **Interactive Prompts**: Prompt for missing arguments with pluggable adapters (clack, inquirer)
- **Discriminated Union**: Support for mutually exclusive argument sets
- **Skill Management**: Manage agent skills (SKILL.md) with file-based install/uninstall
- **Fast Startup**: Automatic Node.js compile cache (V8 code cache) integration, with a `generate-shim` command to cache the whole CLI graph

## Requirements

- Node.js >= 20.12.0 (excluding 21.0.0 - 21.6.x)
- Zod >= 4.2.1

## Installation

```bash
npm install politty zod
# or
pnpm add politty zod
# or
yarn add politty zod
```

### Using valibot instead of zod

politty is also available as [`@politty/valibot`](https://www.npmjs.com/package/@politty/valibot), built on [valibot](https://valibot.dev/) schemas — same API (`defineCommand`, `arg`, `runMain`, and all subpath modules), and its published build never loads zod:

```bash
npm install @politty/valibot valibot
```

```typescript
import * as v from "valibot";
import { defineCommand, runMain, arg } from "@politty/valibot";

const command = defineCommand({
  name: "greet",
  args: v.object({
    name: arg(v.string(), { description: "Name to greet", positional: true }),
    loud: arg(v.optional(v.boolean(), false), { alias: "l" }),
  }),
  run: (args) => {
    const greeting = `Hello, ${args.name}!`;
    console.log(args.loud ? greeting.toUpperCase() : greeting);
  },
});

runMain(command);
```

Field descriptions can also come from valibot's own metadata actions. They are actions, not schemas, so they belong inside `v.pipe(...)`: `v.pipe(v.string(), v.description("..."))` or `v.pipe(v.string(), v.metadata({ description: "..." }))`. The one zod-only feature without a valibot counterpart is the `politty/augment` module (zod `GlobalMeta` interface augmentation) — use `arg()` or `v.metadata()` instead. The default `politty` entry point is an alias of `@politty/zod`.

### Using zod/mini instead of zod

politty is also available as [`@politty/zod-mini`](https://www.npmjs.com/package/@politty/zod-mini), built on [`zod/mini`](https://zod.dev/) — the same `zod` package's minimal, function-style entry point instead of its chainable classic API — for a smaller bundle. Same API (`defineCommand`, `arg`, `runMain`, and all subpath modules):

```bash
npm install @politty/zod-mini zod
```

```typescript
import * as z from "zod/mini";
import { defineCommand, runMain, arg } from "@politty/zod-mini";

const command = defineCommand({
  name: "greet",
  args: z.object({
    name: arg(z.string(), { description: "Name to greet", positional: true }),
    loud: arg(z._default(z.boolean(), false), { alias: "l" }),
  }),
  run: (args) => {
    const greeting = `Hello, ${args.name}!`;
    console.log(args.loud ? greeting.toUpperCase() : greeting);
  },
});

runMain(command);
```

`zod/mini` drops classic zod's chainable sugar (`.optional()`, `.default()`, `.describe()`, `.meta()`), so schemas are built with functions instead (`z.optional(z.string())`, `z._default(z.string(), "x")`). Field descriptions come from `arg()` or from zod's own metadata registry: `schema.register(z.globalRegistry, { description: "..." })`. The `politty/augment` module (classic zod's `GlobalMeta` interface augmentation) has no `@politty/zod-mini` counterpart for the same reason it has none for valibot — use `arg()` or the registry instead.

You can write your schemas against either `import * as z from "zod/mini"` or [`import * as z from "@zod/mini"`](https://zod.dev/packages/mini) — `@zod/mini` re-exports `zod/mini` (same classes, same `globalRegistry`), so schemas built either way are fully interchangeable. Per zod's own installation instructions, install `@zod/mini` alongside `zod` (`npm install zod @zod/mini`), not instead of it — `@zod/mini` only re-exports `zod/mini` from a peer dependency on `zod`, so `zod` still needs to be resolvable in your project either way.

### Using Standard Schema validators

Install [`@politty/standard`](https://www.npmjs.com/package/@politty/standard) and use it with a synchronous Standard Schema validator, such as zod or valibot:

```bash
npm install @politty/standard zod
```

Pass the schema directly as `args` when it exposes `~standard.jsonSchema.input`. Otherwise, use `standardArgs(schema, { jsonSchema })` to supply the converter separately. Use the `fields` option to set CLI metadata by input field name. Import `arg` from `@politty/standard`, not from `politty`: `@politty/standard` bundles its own core, so an `arg()` created by `politty` (the zod flavor) carries metadata that standard commands do not read, and its alias, positional, and effect settings are silently ignored.

```typescript
import { z } from "zod";
import { defineCommand, runMain, standardArgs } from "@politty/standard";

const command = defineCommand({
  name: "greet",
  args: standardArgs(
    z.object({
      name: z.string().describe("Name to greet"),
      loud: z.boolean().default(false),
    }),
    { fields: { name: { positional: true }, loud: { alias: "l" } } },
  ),
  run: ({ name, loud }) => {
    const greeting = `Hello, ${name}!`;
    console.log(loud ? greeting.toUpperCase() : greeting);
  },
});

runMain(command);
```

If conversion comes from a separate function, pass its result as the `jsonSchema` option. For example, with Valibot and `@valibot/to-json-schema`, use `standardArgs(schema, { jsonSchema: toStandardJsonSchema(schema) })`.

The adapter reads Draft 2020-12 input schemas for objects, `anyOf` unions, `oneOf` exclusive unions, and object `allOf` intersections. Local JSON Pointer references are supported. The original validator still applies defaults, transforms values, and decides whether the arguments are valid. Numeric options generally arrive as strings, so use a validator that coerces them when needed. Numeric and boolean discriminator literals are normalized to select a tagged branch.

Use `standardArgs(schema, { discriminator: "kind" })` to choose the tag field explicitly when each branch exposes distinct literal choices. If the converter omits those choices, pass `discriminator: { field: "kind", values: ["read", "write"] }`, with one value or list of values per branch. For an untagged union whose branches have different effects or package requirements, pass the original branch validators as `branches`, in the same order as the converted alternatives. Wrap a branch with `standardArgs` to set metadata specific to it. A converter may flatten an intersection into a single object, in which case the CLI uses the resulting object shape.

For an `allOf` intersection, `branches` can supply metadata from each operand. If several operands define the same field, metadata from earlier operands takes precedence and later operands fill in missing settings. Two settings are combined instead: a field is required when any operand requires it (an earlier `required: false` does not override a later `required: true`), and completion `choices` are the values every operand allows. Register a single effect per field.

A JSON Schema converter may omit CLI-specific settings or leave a field's input shape opaque. Use `fields` to supply a parser `type`, completion `choices`, `required` for CLI routing and help, or a displayed `defaultValue`. These settings affect the CLI and its help. The validator still controls accepted values and supplies runtime defaults. Field schemas registered with `arg(field, meta)` can also be linked by name, for example `standardArgs(schema, { fields: { port } })` after calling `arg(port, { alias: "p" })`. Set `unknownKeys` to choose `"strict"`, `"strip"`, or `"passthrough"`.

Use `unflatten(standardArgs(schema, options))` to nest flat object outputs while keeping CLI flags and validation paths flat. Dot-separated keys work by default. The helper also supports kebab-case and camelCase prefixes. See the [composite workspace CLI](./playground/34-standard/workspace.ts) for runnable examples.

Standard commands use the `@politty/standard/{completion,docs,skill,agent,prompt,compile-cache,vite}` entry points. The Clack and Inquirer integrations are available at `@politty/standard/prompt/clack` and `@politty/standard/prompt/inquirer`. Pass the enclosing schema as `globalArgs` for generated docs. For a standalone field in an option table, use `standardField(field, { required: true })` to supply the requiredness normally declared by its parent object.

## Quick Start

```typescript
import { z } from "zod";
import { defineCommand, runMain, arg } from "politty";

const command = defineCommand({
  name: "greet",
  description: "A CLI tool that displays greetings",
  args: z.object({
    name: arg(z.string(), {
      positional: true,
      description: "Name of the person to greet",
    }),
    greeting: arg(z.string().default("Hello"), {
      alias: "g",
      description: "Greeting phrase",
    }),
    loud: arg(z.boolean().default(false), {
      alias: "l",
      description: "Output in uppercase",
    }),
  }),
  run: (args) => {
    let message = `${args.greeting}, ${args.name}!`;
    if (args.loud) {
      message = message.toUpperCase();
    }
    console.log(message);
  },
});

runMain(command);
```

Example usage:

```bash
$ my-cli World
Hello, World!

$ my-cli World -g "Hi" -l
HI, WORLD!

$ my-cli --help
greet

A CLI tool that displays greetings

Usage: greet [options] <name>

Arguments:
  <name>                          Name of the person to greet

Options:
  -g, --greeting <GREETING>       Greeting phrase (default: "Hello")
  -l, --loud                      Output in uppercase (default: false)
  -h, --help                      Show help
  -H, --help-all                  Show help with all subcommand options
  --help-json                     Show help as JSON
```

Every command also accepts `--help-json`, which prints the same information as a single JSON object instead of formatted text — useful for tools that consume a CLI's help programmatically (e.g. generating docs or another UI) rather than parsing `--help`'s output:

```bash
$ my-cli --help-json
{"name":"greet","commandPath":[],"rootName":"greet","description":"A CLI tool that displays greetings","usage":{"commandName":"greet","hasGlobalOptions":false,"hasOptions":true,"positionals":[{"name":"name","required":true}]},"builtinOptions":{"help":"Show help","helpAll":"Show help with all subcommand options","helpJson":"Show help as JSON"},"schemaType":"object","positionals":[{"name":"name","cliName":"name","positional":true,"required":true,"type":"string","description":"Name of the person to greet"}],"options":[{"name":"greeting","cliName":"greeting","positional":false,"required":false,"type":"string","alias":["g"],"description":"Greeting phrase","defaultValue":"Hello"},{"name":"loud","cliName":"loud","positional":false,"required":false,"type":"boolean","alias":["l"],"description":"Output in uppercase","defaultValue":false}]}
```

Unlike `--help-all` (which only expands subcommand options when asked), `--help-json` always includes the full recursive subcommand tree — except for legacy subcommands registered without `lazy()`, which have no synchronous metadata available and appear only as `{ name, unresolved: true }`. Call `generateHelpData(command, options?)` directly to get the same `HelpData` object without going through argv parsing — see [API Reference](./docs/api-reference.md#generatehelpdata).

## Basic Usage

### Defining Arguments

Use the `arg()` function to define argument metadata:

```typescript
import { z } from "zod";
import { arg, defineCommand } from "politty";

const command = defineCommand({
  name: "example",
  args: z.object({
    // Positional argument (required)
    input: arg(z.string(), {
      positional: true,
      description: "Input file",
    }),

    // Optional positional argument
    output: arg(z.string().optional(), {
      positional: true,
      description: "Output file",
    }),

    // Flag (with alias)
    verbose: arg(z.boolean().default(false), {
      alias: "v",
      description: "Verbose output",
    }),

    // Environment variable fallback
    apiKey: arg(z.string().optional(), {
      env: "API_KEY",
      description: "API key",
    }),

    // Array argument (--file a.txt --file b.txt)
    files: arg(z.array(z.string()).default([]), {
      alias: "f",
      description: "Files to process",
    }),
  }),
  run: (args) => {
    console.log(args);
  },
});
```

Use `args.$source(name)` to check whether a value came from an explicit CLI token, an `env` fallback, a `prompt` resolver answer, or none of these (e.g. a schema default). It's typed as optional since directly-constructed args objects (e.g. in unit tests) won't have it:

```typescript
run: (args) => {
  args.$source?.("apiKey"); // "cli" | "env" | "prompt" | "default"
},
```

It is also available on an `effect`'s context args, which is how a flag whose parsed value cannot reveal its own origin — a boolean, say — tells an explicitly typed `--flag=false` apart from the schema default:

```typescript
json: arg(z.boolean().default(false), {
  effect: (value, { args }) => {
    if (args.$source?.("json") !== "cli") applyDefaultFromEnvironment();
  },
}),
```

### Subcommands

Define Git-style subcommands:

```typescript
import { z } from "zod";
import { arg, defineCommand, runMain } from "politty";

const initCommand = defineCommand({
  name: "init",
  description: "Initialize a project",
  aliases: ["i"],
  args: z.object({
    template: arg(z.string().default("default"), {
      alias: "t",
      description: "Template name",
    }),
  }),
  run: (args) => {
    console.log(`Initializing with template: ${args.template}`);
  },
});

const buildCommand = defineCommand({
  name: "build",
  description: "Build the project",
  aliases: ["b"],
  args: z.object({
    output: arg(z.string().default("dist"), {
      alias: "o",
      description: "Output directory",
    }),
    minify: arg(z.boolean().default(false), {
      alias: "m",
      description: "Minify output",
    }),
  }),
  run: (args) => {
    console.log(`Building to: ${args.output}`);
  },
});

const cli = defineCommand({
  name: "my-cli",
  description: "Example CLI with subcommands",
  subCommands: {
    init: initCommand,
    build: buildCommand,
  },
});

runMain(cli, { version: "1.0.0" });
```

Example usage:

```bash
$ my-cli init -t react
$ my-cli i -t react        # alias for init
$ my-cli build -o out -m
$ my-cli b -o out -m        # alias for build
$ my-cli --help
```

### Lifecycle Hooks

Execute hooks in `setup` → `run` → `cleanup` order. The `cleanup` hook is always executed, even if an error occurs:

```typescript
const command = defineCommand({
  name: "db-query",
  description: "Execute database queries",
  args: z.object({
    database: arg(z.string(), {
      alias: "d",
      description: "Database connection string",
    }),
    query: arg(z.string(), {
      alias: "q",
      description: "SQL query",
    }),
  }),
  setup: async ({ args }) => {
    console.log("[setup] Connecting to database...");
    // Establish DB connection
  },
  run: async (args) => {
    console.log("[run] Executing query...");
    // Execute query
    return { rowCount: 42 };
  },
  cleanup: async ({ args, error }) => {
    console.log("[cleanup] Closing connection...");
    if (error) {
      console.error(`Error occurred: ${error.message}`);
    }
    // Close connection
  },
});
```

## API

### `defineCommand(options)`

Define a command.

| Option        | Type                          | Description         |
| ------------- | ----------------------------- | ------------------- |
| `name`        | `string`                      | Command name        |
| `description` | `string?`                     | Command description |
| `args`        | `ZodSchema`                   | Argument schema     |
| `aliases`     | `string[]?`                   | Command aliases     |
| `subCommands` | `Record<string, Command>?`    | Subcommands         |
| `setup`       | `(context) => Promise<void>?` | Setup hook          |
| `run`         | `(args) => T?`                | Run function        |
| `cleanup`     | `(context) => Promise<void>?` | Cleanup hook        |

### `runMain(command, options?)`

CLI entry point. Handles signals and calls `process.exit()`: `2` for an invalid command line, `1` for other failures, or the code an `onUnknownSubcommand` handler returns.

```typescript
runMain(command, {
  version: "1.0.0", // Displayed with --version flag
});
```

### `runCommand(command, argv, options?)`

Programmatic/testing entry point. Does not call `process.exit()` and returns a result object.

```typescript
const result = await runCommand(command, ["arg1", "--flag"]);
if (result.success) {
  console.log(result.result);
} else {
  console.error(result.error);
}
```

### `arg(schema, meta)`

Attach metadata to an argument.

| Metadata      | Type          | Description                                                              |
| ------------- | ------------- | ------------------------------------------------------------------------ |
| `positional`  | `boolean?`    | Treat as positional argument                                             |
| `alias`       | `string?`     | Short alias (e.g., `-v`)                                                 |
| `description` | `string?`     | Argument description                                                     |
| `placeholder` | `string?`     | Placeholder shown in help                                                |
| `env`         | `string?`     | Environment variable name (fallback)                                     |
| `completion`  | `object?`     | Shell completion configuration                                           |
| `prompt`      | `PromptMeta?` | Interactive prompt configuration ([docs](./docs/interactive-prompts.md)) |

## Shell Completion

politty provides automatic shell completion generation for bash, zsh, and fish.
The default generated script is a small runtime dispatcher: when the user
presses TAB, it resolves the executable currently visible on `PATH` and uses a
bundled static worker from that executable's package when one is available. If
no package-relative bundled worker is found, it falls back to a per-binary
static worker cache and regenerates that cache from the hidden
`__refresh-completion` command when needed. Sourced workers are memoized for the
shell session, so warm completions call the worker function directly.
Completion fields that require runtime JavaScript still delegate to the
binary's hidden `__complete` command.
When `NODE_COMPILE_CACHE` is unset, the dispatcher sets it to a
program-specific cache directory before invoking `__complete`, letting Node.js
22+ reuse V8 module compile cache across repeated completion requests.

### Quick Setup

Use `withCompletionCommand` to add completion support to your CLI:

```typescript
import { defineCommand, runMain, withCompletionCommand } from "politty";

const mainCommand = withCompletionCommand(
  defineCommand({
    name: "mycli",
    subCommands: {
      build: buildCommand,
      test: testCommand,
    },
  }),
);

runMain(mainCommand);
```

Then users can enable completions:

```bash
# Bash
eval "$(mycli completion bash)"

# Zsh
eval "$(mycli completion zsh)"

# Fish
mycli completion fish | source
```

For project-local CLIs, put the local binary directory in `PATH` with your
environment manager, for example:

```sh
# .envrc
PATH_add node_modules/.bin
```

Completion then follows the same executable the shell would run.

Published CLIs can ship a fast worker artifact:

```bash
politty generate-worker --bin dist/cli/index.mjs --program mycli --shell zsh --verify
```

or call `generateBundledCompletionWorker()` from `politty/completion` in your
own build script. The default output path is
`dist/completion/<shell>-worker.<ext>`.

The dispatcher looks for common package-relative worker paths such as
`dist/completion/zsh-worker.zsh` from the visible binary. Use
`withCompletionCommand({ bundledWorker: { relativePaths: { zsh: [...] } } })`
to customize the package-relative lookup. For package layouts that cannot be
expressed with relative paths, `bundledWorker.queryCommand: true` lets the
dispatcher ask the binary's hidden `__completion-worker-path` command on the
miss path.

To generate the older static script with command metadata baked in, use:

```bash
eval "$(mycli completion bash --static)"
eval "$(mycli completion zsh --static)"
```

### Value Completion

Define completion hints for arguments:

```typescript
const command = defineCommand({
  name: "build",
  args: z.object({
    // Auto-detected from z.enum()
    format: arg(z.enum(["json", "yaml", "xml"]), {
      alias: "f",
      description: "Output format",
    }),

    // File completion
    config: arg(z.string(), {
      completion: { type: "file", extensions: ["json", "yaml"] },
    }),

    // Directory completion
    outputDir: arg(z.string(), {
      completion: { type: "directory" },
    }),

    // Custom shell command
    branch: arg(z.string().optional(), {
      completion: {
        custom: { shellCommand: "git branch --format='%(refname:short)'" },
      },
    }),

    // Static choices
    environment: arg(z.string(), {
      completion: {
        custom: { choices: ["development", "staging", "production"] },
      },
    }),
  }),
  run: (args) => {
    /* ... */
  },
});
```

## Faster Startup (Compile Cache)

politty integrates Node.js's on-disk compile cache (V8 code cache, Node >= 22.8.0) so warm starts skip recompilation; older runtimes are a silent no-op. `runMain` enables it automatically, which covers dynamically imported modules such as `lazy()` subcommands. To cache the whole CLI graph — politty, zod, and your command definitions — generate a bin shim as part of your build:

```jsonc
// package.json
{
  "bin": { "my-cli": "./dist/bin.js" },
  "scripts": {
    "build": "tsdown", // builds src/cli.ts -> dist/cli.js
    "postbuild": "politty generate-shim --entry ./cli.js",
  },
}
```

`generate-shim` writes an executable shim that enables the cache and loads `--entry` (a specifier relative to the shim) with a dynamic import. The output path and program name come from `package.json` (the `bin` path and the `bin` name), and the shim imports the cache helper from the politty package whose `politty` bin you ran — the one you installed, so it resolves from your package. Packages with multiple bins pass `--entry` once per bin, and `--entry` itself can be omitted when the entry sits next to the shim under a conventional name (`./cli.js`, `./index.js`, ...). See [Faster Startup (Compile Cache)](./docs/recipes.md#faster-startup-compile-cache) for the flags, the opt-out (`compileCache: false`), and the hand-written shim variant.

## AI Coding Agents

politty detects AI coding agents (Claude Code, Codex, Cursor, Gemini CLI, ...) from the environment, following [vercel/detect-agent](https://github.com/vercel/detect-agent)'s spec. Give agents guidance humans never see, and branch on the detected agent at run time:

```typescript
runMain(cli, {
  agentHelp: "**AGENTS:** Pass `--json` and parse stdout instead of the table output.",
});

// In run/setup/cleanup: args.$agent  // e.g. { id: "claude_code", rawId: "claude_code" }, or undefined
// Anywhere: import { detectAgent } from "politty/agent";
```

Set `POLITTY_NO_AGENT=1` to opt out. See [AI Coding Agents](./docs/advanced-features.md#ai-coding-agents).

## Skill Management

politty manages SKILL.md-based agent skills distributed via npm packages.

### Quick Setup

Use `withSkillCommand` to add skill management to your CLI:

```typescript
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineCommand, runMain } from "politty";
import { withSkillCommand } from "politty/skill";

// Resolves to ../skills from both src/ and dist/
const sourceDir = resolve(dirname(fileURLToPath(import.meta.url)), "../skills");

const cli = withSkillCommand(
  defineCommand({
    name: "my-agent",
    subCommands: {/* ... */},
  }),
  { sourceDir, package: "@my-agent/skills" },
);

runMain(cli);
```

`package` identifies who owns these skills. It is combined with the command name as `"{package}:{cliName}"` and must match the `metadata["politty-cli"]` stamp pre-declared in each source SKILL.md — `skills add`/`sync` refuse mismatches, and `remove`/`sync` refuse to delete skills belonging to another tool. The default install mode is `"symlink"` (`.agents/skills/<name>` -> source, `.claude/skills/<name>` -> canonical), so source updates propagate live; on filesystems without symlink support (e.g. Windows without Developer Mode) install throws with guidance to retry with `mode: "copy"`, which recursively copies instead (source updates then require re-running `sync`). See [Skill Management](./docs/skill-management.md) for details.

Skills are SKILL.md files with YAML frontmatter (spec-compliant: https://agentskills.io/specification). The `metadata["politty-cli"]` stamp is authored by the skill package:

```markdown
---
name: commit
description: Git commit message generation
license: MIT
metadata:
  politty-cli: "@my-agent/skills:my-agent"
---

# Instructions for the agent...
```

Then users can manage skills:

```bash
my-agent skills sync              # Remove and reinstall all skills
my-agent skills add commit        # Install a specific skill
my-agent skills remove commit     # Remove a specific skill
my-agent skills list              # List available skills
```

## Documentation

For detailed documentation, see the `docs/` directory:

- [Getting Started](./docs/getting-started.md) - Installation and creating your first command
- [Essentials](./docs/essentials.md) - Core concepts explained
- [Advanced Features](./docs/advanced-features.md) - Subcommands, Discriminated Union
- [Interactive Prompts](./docs/interactive-prompts.md) - Prompt for missing arguments interactively
- [Recipes](./docs/recipes.md) - Testing, configuration, error handling, faster startup (compile cache)
- [Skill Management](./docs/skill-management.md) - Agent skill management (SKILL.md-based)
- [API Reference](./docs/api-reference.md) - Detailed API reference
- [Doc Generation](./docs/doc-generation.md) - Automatic documentation generation

## Examples

The `playground/` directory contains many examples:

- `01-hello-world` - Minimal command configuration
- `02-greet` - Positional arguments and flags
- `03-array-args` - Array arguments
- `05-lifecycle-hooks` - Lifecycle hooks
- `10-subcommands` - Subcommands
- `12-discriminated-union` - Discriminated Union
- `21-lazy-subcommands` - Lazy loading
- `26-command-alias` - Command aliases
- [`34-standard`](./playground/34-standard/README.md) - Standard Schema with a separate JSON Schema converter

For commands or options that need a separately installed package, see [Optional External Packages](./docs/advanced-features.md#optional-external-packages).

## @politty/loculus

Use flat string-input schemas with the same command, help, completion and prompt APIs as `@politty/zod`. See [the adapter guide](packages/loculus/README.md). Install `@politty/loculus` with `loculus ^0.2.3`.

## Repository tests

The unit suite includes fast-check properties for CLI value preservation,
option terminators, and nested argument records, with 300 generated cases per
property. Run them with
`pnpm exec vitest run --project unit packages/core/src/parser/argv-parser.property.test.ts packages/core/src/adapter/unflatten.property.test.ts`.
On failure, fast-check reports a minimized counterexample, `seed`, and `path`;
add the reported `seed` and `path` to that property's `fc.assert` options to replay it.

Additional generated properties cover CLI parsing, negation, case proxies, shell quoting, completion formatting, and unflattening. They run as part of the normal test suite.

## License

MIT
