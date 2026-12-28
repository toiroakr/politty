import type { SchemaLike } from "./adapter/standard-schema.js";
import type { AgentInfo } from "./agent/detect-agent.js";
import type { ExtractedFields } from "./core/schema-extractor.js";
import type { LazyCommand } from "./lazy.js";
import type { PackageRequirement } from "./package-requirements.js";

/**
 * Global args interface for declaration merging (Pattern 3).
 * Users can extend this interface to add global options to all commands:
 *
 * ```ts
 * declare module "politty" {
 *   interface GlobalArgs { verbose: boolean; config?: string; }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- intentionally empty for declaration merging
export interface GlobalArgs {}

/**
 * Dependencies interface for declaration merging: the type of the `deps`
 * that `runMain`/`runCommand` pass to every command as `args.$deps`.
 * Extend it to type `args.$deps` of every `defineCommand`:
 *
 * ```ts
 * declare module "politty" {
 *   interface Deps { clock: () => number; }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- intentionally empty for declaration merging
export interface Deps {}

/**
 * Detect empty interface (used for GlobalArgs declaration merging)
 */
export type IsEmpty<T> = keyof T extends never ? true : false;

/**
 * Where a resolved arg value came from:
 * - `"cli"`: an explicit CLI token (flag or positional)
 * - `"env"`: `field.env` fallback (no CLI token was provided)
 * - `"prompt"`: answered by a `prompt` resolver, whether returned or written
 *   into its `rawArgs` in place
 * - `"default"`: none of the above (e.g. a schema default)
 */
export type ArgSource = "cli" | "env" | "prompt" | "default";

/**
 * Identifies the CLI name a command was invoked with in the current run.
 * - `name`: the literal token typed on the CLI to reach this command
 *   (a canonical subcommand name or one of its `aliases`).
 * - `aliasFor`: set only when `name` is an alias, to the canonical
 *   subcommand name it resolves to; `undefined` when invoked by its
 *   canonical name (or run directly, with no subcommand routing involved).
 */
export interface RunInvocation {
  /** The name or alias actually typed on the CLI to reach this command */
  name: string;
  /** Canonical name `name` is an alias for; undefined when not an alias */
  aliasFor?: string | undefined;
}

/**
 * Example definition for a command
 */
export interface Example {
  /** Command arguments to execute (e.g., "World" or "--loud Alice") */
  cmd: string;
  /** Description of the example */
  desc: string;
  /** Expected output (optional, for documentation) */
  output?: string;
}

/**
 * Logger interface for CLI output
 * Can be overridden by passing a custom logger to runMain or runCommand
 */
export interface Logger {
  /** Log informational message to stdout */
  log(message: string): void;
  /** Log error message to stderr */
  error(message: string): void;
  /** Log warning message to stderr */
  warn?(message: string): void;
}

/**
 * Supported schema types for args: any Standard Schema (zod, valibot, ...)
 * whose output is an object. Adapter packages narrow this back to their
 * library's own schema type in their public exports (e.g. `@politty/zod`
 * exports `ArgsSchema = z.ZodType<Record<string, any>>`).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ArgsSchema = SchemaLike<Record<string, any>>;

/**
 * Context provided to setup function
 */
export interface SetupContext<TArgs = unknown> {
  /** Parsed and validated arguments */
  args: TArgs;
}

/**
 * Context provided to cleanup function
 */
export interface CleanupContext<TArgs = unknown> {
  /** Parsed and validated arguments */
  args: TArgs;
  /** Error if command execution failed */
  error?: Error | undefined;
}

/**
 * Context provided to global setup function (runMain/runCommand level)
 */
export interface GlobalSetupContext {
  /** AI coding agent running the CLI (see `detectAgent`); undefined when none is detected */
  agent?: AgentInfo | undefined;
}

/**
 * Context provided to global cleanup function (runMain/runCommand level)
 */
export interface GlobalCleanupContext {
  /** AI coding agent running the CLI (see `detectAgent`); undefined when none is detected */
  agent?: AgentInfo | undefined;
  /** Error if command execution failed */
  error?: Error | undefined;
  /**
   * Validated global option values recovered when the run failed before the
   * global effects ran (an unknown flag, an invalid value, a failed local
   * validation). A value that fails its own validation is dropped, so the
   * schema's default applies where it defines one. `$source` reports where
   * each value came from. Undefined when the run did not fail that way, no
   * `globalArgs` schema is set, a required global value is missing, or
   * recovering the values throws. A failed `setup` runs before any argument is
   * parsed, so it passes none.
   */
  globalArgs?:
    | (Readonly<IsEmpty<GlobalArgs> extends true ? Record<string, unknown> : GlobalArgs> & {
        $source?: (name: string) => ArgSource;
      })
    | undefined;
}

/**
 * Context passed to a function-form {@link AgentHelp}
 */
export interface AgentHelpContext {
  /** The detected agent */
  agent: AgentInfo;
  /** Subcommand names from the root to the command whose help is shown (empty at the root) */
  commandPath: readonly string[];
}

/**
 * Agent-only guidance prepended to help output (Markdown, rendered like
 * `notes`). A function form can vary it per agent or command, and returns
 * `undefined` to show nothing.
 */
export type AgentHelp = string | ((context: AgentHelpContext) => string | undefined);

/**
 * Base command interface (shared properties)
 * @template TArgsSchema - The args schema type (from the CLI's schema library)
 * @template TArgs - The inferred args type from the schema
 */
export interface CommandBase<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TArgs = unknown,
> {
  /** Command name (required) */
  name: string;
  /** Command description */
  description?: string | undefined;
  /** Alternative names for this command (used as subcommand aliases) */
  aliases?: string[] | undefined;
  /** Argument schema (preserves the original schema type) */
  args: TArgsSchema;
  requiredPackages?: readonly PackageRequirement<TArgs>[] | undefined;
  /** Subcommands */
  subCommands?: SubCommandsRecord | undefined;
  /** Setup hook */
  setup?: ((context: SetupContext<TArgs>) => void | Promise<void>) | undefined;
  /** Cleanup hook */
  cleanup?: ((context: CleanupContext<TArgs>) => void | Promise<void>) | undefined;
  /** Additional notes */
  notes?: string | undefined;
  /** Example usages for this command */
  examples?: Example[] | undefined;
  /**
   * @internal
   * Hook invoked once at the top of `runMain`, before any parsing. Used
   * by `withCompletionCommand` to fire its detached background-refresh
   * spawn. Best-effort; never throws.
   */
  runMainHook?: ((argv: readonly string[]) => void) | undefined;
}

/** A signal that asks a command run by `runMain` to stop */
export type StopSignal = "SIGINT" | "SIGTERM" | "SIGHUP";

/** How a `gracefulShutdown` command is stopped */
export interface GracefulShutdownOptions {
  /**
   * The signals that interrupt `run` while it is stopping. The others are
   * ignored until `run` settles, so an empty list leaves no signal that
   * interrupts. Defaults to every stop signal.
   */
  interruptOn?: readonly StopSignal[] | undefined;
  /**
   * How long the process may go on after SIGHUP, or an `EIO` write error on a
   * terminal, in milliseconds. It then exits with code 1, whether or not `run`
   * and the cleanups are done. Defaults to 30000; a longer finite value than a timer can wait (about 24.8 days)
   * is shortened to that, and `Infinity` sets no limit.
   */
  terminalCloseTimeoutMs?: number | undefined;
}

/**
 * A command with a run function
 * @template TArgsSchema - The args schema type (from the CLI's schema library)
 * @template TArgs - The inferred args type from the schema
 * @template TResult - The return type of the run function
 */
export interface RunnableCommand<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TArgs = unknown,
  TResult = unknown,
> extends CommandBase<TArgsSchema, TArgs> {
  /** Main run function */
  run: (args: TArgs) => TResult;
  /**
   * Under `runMain`, end the command normally when a stop signal arrives while
   * `run` is executing: the first signal only aborts `args.$signal`, and the
   * exit code, error and cleanup follow how `run` settles. A second signal
   * interrupts as usual, or only one that `interruptOn` lists when options are
   * given. A repeated SIGHUP is ignored, even when listed. A signal before `run`
   * starts always interrupts.
   */
  gracefulShutdown?: boolean | GracefulShutdownOptions | undefined;
  /** Not settable alongside `run` (see `NonRunnableCommand.defaultSubCommand`) */
  defaultSubCommand?: undefined;
}

/**
 * A command without a run function (e.g., subcommand-only parent)
 * @template TArgsSchema - The args schema type (from the CLI's schema library)
 * @template TArgs - The inferred args type from the schema
 */
export interface NonRunnableCommand<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TArgs = unknown,
> extends CommandBase<TArgsSchema, TArgs> {
  /** No run function */
  run?: undefined;
  /** Not settable without `run` (see `RunnableCommand.gracefulShutdown`) */
  gracefulShutdown?: undefined;
  /**
   * Name of a `subCommands` entry to run when this command is invoked with
   * no subcommand specified, instead of showing help. Used for CLI plugin
   * dispatch (`onUnknownSubcommand`) to reach a command group whose "no
   * subcommand" case still routes somewhere runnable (e.g. `cli group`
   * falling back to `cli group sub`), without the group itself defining
   * `run` (which would exempt it from plugin dispatch — see
   * `MainOptions.onUnknownSubcommand`).
   *
   * Unknown flags at this level are handled first by its `unknownKeys` mode
   * (the `globalArgs` schema's when this command has no `args`): a strict
   * mode rejects them, and the other modes drop them.
   *
   * Only fires when no tokens are left at this level after unknown flags
   * are dropped (the same condition that would otherwise show help). A
   * local flag meant for the default subcommand is not passed to it, so it
   * still needs the subcommand named explicitly (`cli group sub --limit 10`,
   * not `cli group --limit 10`), since this command's own (typically
   * schema-less) parse level has no way to know `--limit` belongs to `sub`.
   */
  defaultSubCommand?: string | undefined;
}

/**
 * A defined command (union of runnable and non-runnable)
 */
export type Command<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TArgs = unknown,
  TResult = unknown,
> = RunnableCommand<TArgsSchema, TArgs, TResult> | NonRunnableCommand<TArgsSchema, TArgs>;

/**
 * Type alias for any args type.
 * Note: `any` is required here due to TypeScript's function parameter contravariance.
 * Using `unknown` would make it impossible to assign concrete command types to AnyCommand.
 * @internal
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyArgs = any;

/**
 * Type alias for any result type.
 * @internal
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyResult = any;

/**
 * Command type that accepts any args/result types
 * Used in internal functions that don't need specific type information
 */
export type AnyCommand = Command<ArgsSchema | undefined, AnyArgs, AnyResult>;

/**
 * The type of `args.$deps` of a command, which the `deps` that
 * `runMain`/`runCommand` take for it must match.
 */
export type DepsOf<TCommand> =
  TCommand extends CommandBase<ArgsSchema | undefined, infer TArgs>
    ? unknown extends TArgs
      ? unknown
      : TArgs extends { $deps?: infer TDeps }
        ? Exclude<TDeps, undefined>
        : Deps
    : Deps;

/**
 * Subcommand value type (either a command or a lazy-loaded command)
 */
export type SubCommandValue = AnyCommand | (() => Promise<AnyCommand>) | LazyCommand;

/**
 * Record of subcommands indexed by name
 */
export type SubCommandsRecord = Record<string, SubCommandValue>;

/**
 * Shared-argument context passed from the runner to a {@link PromptResolver}.
 */
export interface PromptResolverContext {
  /** Validated global args for command prompts, or values resolved so far for global prompts */
  globalArgs: Record<string, unknown>;
}

/**
 * Async callback to resolve missing argument values interactively.
 * Called after env fallback, before schema validation.
 * Provided by adapter subpath modules (e.g. `politty/prompt/clack`).
 */
export type PromptResolver = (
  rawArgs: Record<string, unknown>,
  extracted: ExtractedFields,
  context?: PromptResolverContext,
) => Promise<Record<string, unknown>>;

/**
 * Options for runMain (CLI entry point)
 * @template TDeps - The type of `deps` (the root command's `args.$deps` type when passed to `runMain`)
 */
export interface MainOptions<TDeps = never> {
  /** Command version */
  version?: string;
  /** Enable debug mode (show stack traces on errors) */
  debug?: boolean;
  /** Capture console and process.stdout/stderr output during execution (default: false) */
  captureLogs?: boolean;
  /**
   * Skip command definition validation (useful in production where tests already verified).
   * A field declared in both `globalArgs` and a command's `args` is then not rejected, and
   * the command's value wins.
   */
  skipValidation?: boolean;
  /** Custom logger for output (default: console) */
  logger?: Logger;
  /**
   * Global args schema (shared across all subcommands). Its `unknownKeys`
   * mode also handles unknown flags given to a command group without `args`.
   */
  globalArgs?: ArgsSchema;
  /** Global setup hook (runs before command execution) */
  setup?: ((context: GlobalSetupContext) => void | Promise<void>) | undefined;
  /** Global cleanup hook (runs after command execution, always executes even on error) */
  cleanup?: ((context: GlobalCleanupContext) => void | Promise<void>) | undefined;
  /** Whether to display errors to stderr before process.exit (default: true) */
  displayErrors?: boolean;
  /** Prompt resolver for interactive missing-arg prompts (e.g. from `politty/prompt/clack`). */
  prompt?: PromptResolver | undefined;
  /**
   * Guidance for AI coding agents, shown above `--help`/`--help-all` output
   * (and the help shown for a missing or unknown subcommand) only when
   * `detectAgent()` detects one; humans never see it. `--help-json` carries
   * it as the `agentHelp` field.
   */
  agentHelp?: AgentHelp | undefined;
  /**
   * Fallback hook for CLI plugin dispatch, invoked when a positional is not a
   * known subcommand at any level whose command exposes subcommands (e.g. exec
   * an external `<cli>-<path...>-<name>` binary).
   *
   * Return a number to treat it as handled and exit with that code; return
   * `undefined` (or omit) to fall back to the default unknown-subcommand/help
   * behavior. Not invoked for internal `__*` subcommands.
   */
  onUnknownSubcommand?: UnknownSubcommandHandler | undefined;
  /**
   * Node.js on-disk compile cache (V8 code cache) control. `runMain` enables
   * it before executing the command so dynamically imported modules (e.g.
   * `lazy()` subcommands) skip recompilation on warm starts (Node >= 22.8.0;
   * no-op otherwise).
   * - omitted / `true`: derive the directory from the command name
   *   (`${XDG_CACHE_HOME:-$HOME/.cache}/<sanitized name>/node-compile-cache`,
   *   shared with shell-completion workers; the name is reduced to a single
   *   safe path segment, e.g. `@scope/cli` → `scope-cli`)
   * - `string`: use this cache directory
   * - `false`: do not enable
   *
   * The `NODE_COMPILE_CACHE` environment variable always takes precedence.
   * Note: the entry module's static import graph is compiled before `runMain`
   * runs and cannot be cached here — see the `compile-cache` subpath for the
   * bin-shim pattern that covers it.
   */
  compileCache?: boolean | string;
  /**
   * Dependencies to hand to every command as `args.$deps` (non-enumerable,
   * like `$agent`), such as API client factories, so tests can pass fakes
   * through `runCommand` instead of replacing modules. politty never reads it.
   */
  deps?: TDeps | undefined;
}

/**
 * Handler for an unrecognized subcommand. See {@link MainOptions.onUnknownSubcommand}.
 */
export type UnknownSubcommandHandler = (context: {
  /**
   * Known subcommand names traversed before the unknown name (excludes the
   * root command name). Empty at the root level.
   */
  commandPath: readonly string[];
  /** The unrecognized subcommand name (first unmatched positional). */
  name: string;
  /** Args following the name, forwarded verbatim to the plugin. */
  args: readonly string[];
  /**
   * Option tokens the host consumed before the unknown name across every
   * traversed level (e.g. global flags typed before the plugin command),
   * excluding the traversed subcommand names themselves. Concatenate with
   * `args` to reconstruct the user's full flag set when forwarding to a
   * plugin: `[...precedingArgs, ...args]`.
   */
  precedingArgs: readonly string[];
}) => number | undefined | Promise<number | undefined>;

/**
 * Options for runCommand (programmatic/test usage)
 * @template TDeps - The type of `deps` (the command's `args.$deps` type when passed to `runCommand`)
 */
export interface RunCommandOptions<TDeps = never> {
  /** Enable debug mode (show stack traces on errors) */
  debug?: boolean;
  /** Capture console and process.stdout/stderr output during execution (default: false) */
  captureLogs?: boolean;
  /**
   * Skip command definition validation (useful in production where tests already verified).
   * A field declared in both `globalArgs` and a command's `args` is then not rejected, and
   * the command's value wins.
   */
  skipValidation?: boolean;
  /** Custom logger for output (default: console) */
  logger?: Logger;
  /**
   * Global args schema (shared across all subcommands). Its `unknownKeys`
   * mode also handles unknown flags given to a command group without `args`.
   */
  globalArgs?: ArgsSchema;
  /** Global setup hook (runs before command execution) */
  setup?: ((context: GlobalSetupContext) => void | Promise<void>) | undefined;
  /** Global cleanup hook (runs after command execution, always executes even on error) */
  cleanup?: ((context: GlobalCleanupContext) => void | Promise<void>) | undefined;
  /** Prompt resolver for interactive missing-arg prompts (e.g. from `politty/prompt/clack`). */
  prompt?: PromptResolver | undefined;
  /**
   * Guidance for AI coding agents, shown above `--help`/`--help-all` output
   * (and the help shown for a missing or unknown subcommand) only when
   * `detectAgent()` detects one; humans never see it. `--help-json` carries
   * it as the `agentHelp` field.
   */
  agentHelp?: AgentHelp | undefined;
  /**
   * Dependencies to hand to the command as `args.$deps` (see
   * `MainOptions.deps`). Not taken from a CLI that the Vite plugin recorded.
   */
  deps?: TDeps | undefined;
}

/**
 * Internal options for command execution (not exported)
 * @internal
 */
export interface InternalRunOptions {
  /** Custom argv */
  argv?: string[] | undefined;
  /** Show subcommands in help */
  showSubcommands?: boolean | undefined;
  /** Show subcommand options in help */
  showSubcommandOptions?: boolean | undefined;
  /** Handle signals (see `StopSignal`) */
  handleSignals?: boolean | undefined;
  /** Enable debug mode */
  debug?: boolean | undefined;
  /** Capture console and process.stdout/stderr output */
  captureLogs?: boolean | undefined;
  /** Skip command definition validation */
  skipValidation?: boolean | undefined;
  /** Custom logger for output */
  logger?: Logger | undefined;
  /** Global args schema (shared across all subcommands) */
  globalArgs?: ArgsSchema | undefined;
  /** @internal */
  prompt?: PromptResolver | undefined;
  /** @internal Fallback handler for unknown subcommands (CLI plugin dispatch). */
  onUnknownSubcommand?: UnknownSubcommandHandler | undefined;
  /** @internal Agent-only help preamble */
  agentHelp?: AgentHelp | undefined;
  /** Dependencies attached to args as `$deps` */
  deps?: unknown;
}

/**
 * Log level type
 */
export type LogLevel = "log" | "info" | "debug" | "warn" | "error";

/**
 * Output stream type
 */
export type LogStream = "stdout" | "stderr";

/**
 * A single log entry collected during command execution
 */
export interface LogEntry {
  /** Log message */
  message: string;
  /** Timestamp when the log was recorded */
  timestamp: Date;
  /** Log level */
  level: LogLevel;
  /** Output stream (stdout or stderr) */
  stream: LogStream;
}

/**
 * Collected logs during command execution
 */
export interface CollectedLogs {
  /** All log entries in order */
  entries: LogEntry[];
}

/**
 * Successful command execution result
 */
export interface RunResultSuccess<T = unknown> {
  /** Indicates successful execution */
  success: true;
  /** Command return value */
  result: T | undefined;
  /** Error that occurred during execution */
  error?: never;
  /** Exit code (always 0 for success) */
  exitCode: 0;
  /** Collected logs during execution */
  logs: CollectedLogs;
}

/**
 * Failed command execution result
 */
export interface RunResultFailure {
  /** Indicates failed execution */
  success: false;
  /** Command return value */
  result?: never;
  /** Error that occurred during execution */
  error: Error;
  /**
   * Exit code: 2 when the command line is invalid (an unknown flag or
   * subcommand, an unexpected positional argument, or arguments that fail
   * validation), 1 for other failures, or the exit code an
   * `onUnknownSubcommand` plugin returned
   */
  exitCode: number;
  /** Collected logs during execution */
  logs: CollectedLogs;
}

/**
 * Result of command execution (discriminated union)
 */
export type RunResult<T = unknown> = RunResultSuccess<T> | RunResultFailure;
