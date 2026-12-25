import type { InternalArgsSchema } from "../adapter/internal-args.js";
import type { InferSchemaOutput, SchemaLike } from "../adapter/standard-schema.js";
import type { AgentInfo } from "../agent/detect-agent.js";
import type { LazyCommand } from "../lazy.js";
import type { PackageRequirement } from "../package-requirements.js";
import type {
  ArgSource,
  ArgsSchema,
  Command,
  Deps,
  DepsOf,
  Example,
  GlobalArgs,
  GracefulShutdownOptions,
  IsEmpty,
  NonRunnableCommand,
  RunInvocation,
  RunnableCommand,
  SubCommandsRecord,
} from "../types.js";
import type { WithCaseVariants } from "./case-types.js";

/**
 * Infer args type from schema, defaults to empty object if undefined.
 * Wraps with WithCaseVariants so both camelCase and kebab-case access is typed.
 *
 * politty's internal validator-free descriptors are checked before the
 * schema-library branch: they present themselves as `ArgsSchema` at the
 * type level (see `InternalArgsSchema`), so without the brand check they
 * would fall into `z.infer` and lose their field types.
 */
type InferArgs<TArgsSchema> =
  TArgsSchema extends InternalArgsSchema<infer TInternalOut>
    ? WithCaseVariants<TInternalOut>
    : TArgsSchema extends SchemaLike
      ? WithCaseVariants<InferSchemaOutput<TArgsSchema>>
      : Record<string, never>;

/**
 * Merge local args with global args.
 * No-op when TGlobalArgs is empty (default GlobalArgs not extended).
 * Wraps TGlobalArgs with WithCaseVariants for dual-case access.
 */
export type MergedArgs<TLocalArgs, TGlobalArgs> =
  IsEmpty<TGlobalArgs> extends true ? TLocalArgs : TLocalArgs & WithCaseVariants<TGlobalArgs>;

/**
 * Add the `$source`, `$invocation`, `$agent`, `$signal` and `$deps` run-time metadata helpers.
 *
 * `$source` reports whether a given field's final value came from an
 * explicit CLI token, a `field.env` fallback, a `prompt` resolver answer, or
 * none of these (e.g. a schema default). Its `name` parameter is typed as a plain `string`
 * (not `keyof T`) since the runtime helper deliberately accepts either
 * camelCase or kebab-case field names (matching `createDualCaseProxy`'s
 * dual-case access) and returns `"default"` for anything it doesn't
 * recognize. A `keyof T`-based type would also be unsound for
 * discriminated-union `args` schemas, where narrowing `args` to one branch
 * doesn't retroactively narrow `$source`'s already-fixed parameter type.
 *
 * `$invocation` reports the CLI name (canonical or alias) this command was
 * invoked with.
 *
 * `$agent` reports the AI coding agent running the CLI (see `detectAgent`),
 * or `undefined` when none is detected.
 *
 * `$signal` is aborted when `runMain` receives a stop signal before `run`
 * settles, with or without `gracefulShutdown`. `runCommand` never aborts it.
 *
 * `$deps` is the `deps` option given to `runMain` or `runCommand`, or
 * `undefined` when none was given.
 */
type WithRunMeta<T, TDeps> = T & {
  $source?: (name: string) => ArgSource;
  $invocation?: RunInvocation;
  $agent?: AgentInfo | undefined;
  $signal?: AbortSignal;
  /** The `deps` given to `runMain`/`runCommand`. Non-enumerable: `{ ...args }` drops it. */
  $deps?: TDeps | undefined;
};

/**
 * Resolve merged args from schema, global args and deps types
 */
type ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps = Deps> = WithRunMeta<
  MergedArgs<InferArgs<TArgsSchema>, TGlobalArgs>,
  TDeps
>;

/**
 * Resolve the set of subcommand keys usable by `defaultSubCommand`, given the
 * `subCommands` type inferred from a `defineCommand` call's config literal.
 * `never` when no `subCommands` were provided, so `defaultSubCommand` cannot
 * be set on a command without any subcommands.
 */
type DefaultSubCommandKey<TSubCommands> = TSubCommands extends SubCommandsRecord
  ? keyof TSubCommands & string
  : never;

/**
 * What a subcommand that needs `$deps` its parent does not provide is typed as, so that the
 * error TypeScript reports names both types.
 */
interface SubCommandNeedsDeps<TNeeds, TParentDeclares> {
  error: "this subcommand needs $deps that its parent command does not declare; define the parent with the same createDefineCommand<GlobalArgs, Deps>() or extend Deps";
  needs: TNeeds;
  parentDeclares: TParentDeclares;
}

/**
 * A subcommand (or the command a lazy one loads or describes) as the parent can host it: itself
 * when the parent's `$deps` type is assignable to the one the subcommand needs, so that
 * `args.$deps` is what the subcommand expects, and {@link SubCommandNeedsDeps} otherwise.
 * `DepsOf` is `unknown` for a command whose type is not known (`AnyCommand`), which any `$deps` fits.
 */
type DepsFit<TChild, TParentDeps> = TChild extends () => Promise<infer TLoaded>
  ? DepsFitOf<TChild, TLoaded, TParentDeps>
  : TChild extends LazyCommand<infer TMeta, infer TLoaded>
    ? DepsFitOf<TChild, TMeta | TLoaded, TParentDeps>
    : DepsFitOf<TChild, TChild, TParentDeps>;

type DepsFitOf<TChild, TCommand, TParentDeps> =
  true extends MisfitOf<TCommand, TParentDeps>
    ? SubCommandNeedsDeps<DepsOf<TCommand>, TParentDeps>
    : TChild;

/**
 * `true` for each command in the union `TCommand` whose deps the parent does not provide. A
 * loader that returns one of several commands is checked against each, not against the union of
 * their deps, which a parent providing only one member's deps would satisfy. `undefined` is
 * dropped from the parent's side because `DepsOf` drops it from the command's.
 */
type MisfitOf<TCommand, TParentDeps> = TCommand extends unknown
  ? [Exclude<TParentDeps, undefined>] extends [DepsOf<TCommand>]
    ? false
    : true
  : never;

/**
 * Config for defining a command
 * @template TArgsSchema - The args schema type (from the CLI's schema library)
 * @template TResult - The return type of run function (void if no run)
 * @template TGlobalArgs - Global args type (from declaration merging or factory)
 * @template TSubCommands - The `subCommands` record type (inferred from the config literal)
 * @template TDeps - The type of `args.$deps` (from declaration merging or factory)
 */
interface DefineCommandConfig<
  TArgsSchema extends ArgsSchema | undefined,
  TResult,
  TGlobalArgs,
  TSubCommands extends SubCommandsRecord | undefined = undefined,
  TDeps = Deps,
> {
  name: string;
  description?: string;
  requiredPackages?: readonly PackageRequirement<ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>>[];
  aliases?: string[];
  args?: TArgsSchema;
  subCommands?: TSubCommands & { [K in keyof TSubCommands]: DepsFit<TSubCommands[K], TDeps> };
  setup?: (context: {
    args: ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>;
  }) => void | Promise<void>;
  run?: (args: ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>) => TResult;
  cleanup?: (context: {
    args: ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>;
    error?: Error | undefined;
  }) => void | Promise<void>;
  notes?: string;
  examples?: Example[];
}

/**
 * The overloaded `defineCommand` signature, parameterized by the args-schema
 * constraint. Core's `defineCommand` uses the Standard-Schema-based
 * {@link ArgsSchema}; adapter packages re-pin the same runtime function to
 * their library's schema type (e.g. `DefineCommandFn<z.ZodType<...>>` in
 * `@politty/zod`) so a schema from the wrong library is rejected at the type
 * level instead of failing at runtime in the registered adapter.
 */
export interface DefineCommandFn<TArgsBase extends ArgsSchema = ArgsSchema> {
  <
    TArgsSchema extends TArgsBase | undefined = undefined,
    TResult = void,
    TGlobalArgs = GlobalArgs,
    TSubCommands extends SubCommandsRecord | undefined = undefined,
  >(
    config: RunnableConfig<TArgsSchema, TResult, TGlobalArgs, TSubCommands>,
  ): RunnableCommand<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs>, TResult>;
  <
    TArgsSchema extends TArgsBase | undefined = undefined,
    TGlobalArgs = GlobalArgs,
    TSubCommands extends SubCommandsRecord | undefined = undefined,
  >(
    config: NonRunnableConfig<TArgsSchema, TGlobalArgs, TSubCommands>,
  ): NonRunnableCommand<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs>>;
}

/**
 * `defineCommand` with a pre-bound global args type — the shape returned by
 * {@link createDefineCommand}. Parameterized by the args-schema constraint
 * for the same adapter re-pinning as {@link DefineCommandFn}.
 */
export interface BoundDefineCommandFn<
  TGlobalArgs,
  TArgsBase extends ArgsSchema = ArgsSchema,
  TDeps = Deps,
> {
  <
    TArgsSchema extends TArgsBase | undefined = undefined,
    TResult = void,
    TSubCommands extends SubCommandsRecord | undefined = undefined,
  >(
    config: RunnableConfig<TArgsSchema, TResult, TGlobalArgs, TSubCommands, TDeps>,
  ): RunnableCommand<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>, TResult>;
  <
    TArgsSchema extends TArgsBase | undefined = undefined,
    TSubCommands extends SubCommandsRecord | undefined = undefined,
  >(
    config: NonRunnableConfig<TArgsSchema, TGlobalArgs, TSubCommands, TDeps>,
  ): NonRunnableCommand<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>>;
}

/**
 * The `createDefineCommand` signature, parameterized by the args-schema
 * constraint for adapter re-pinning (see {@link DefineCommandFn}).
 */
export interface CreateDefineCommandFn<TArgsBase extends ArgsSchema = ArgsSchema> {
  <TGlobalArgs, TDeps = Deps>(): BoundDefineCommandFn<TGlobalArgs, TArgsBase, TDeps>;
}

/**
 * Config with run function (runnable command)
 */
export interface RunnableConfig<
  TArgsSchema extends ArgsSchema | undefined,
  TResult,
  TGlobalArgs,
  TSubCommands extends SubCommandsRecord | undefined = undefined,
  TDeps = Deps,
> extends DefineCommandConfig<TArgsSchema, TResult, TGlobalArgs, TSubCommands, TDeps> {
  run: (args: ResolvedArgs<TArgsSchema, TGlobalArgs, TDeps>) => TResult;
  /** See `RunnableCommand.gracefulShutdown` */
  gracefulShutdown?: boolean | GracefulShutdownOptions;
  /** Not settable alongside `run` (see `NonRunnableConfig.defaultSubCommand`) */
  defaultSubCommand?: undefined;
}

/**
 * Config without run function (non-runnable command)
 */
export interface NonRunnableConfig<
  TArgsSchema extends ArgsSchema | undefined,
  TGlobalArgs,
  TSubCommands extends SubCommandsRecord | undefined = undefined,
  TDeps = Deps,
> extends Omit<DefineCommandConfig<TArgsSchema, void, TGlobalArgs, TSubCommands, TDeps>, "run"> {
  run?: undefined;
  /** Not settable without `run` (see `RunnableConfig.gracefulShutdown`) */
  gracefulShutdown?: undefined;
  /**
   * Name of a `subCommands` entry to run when this command is invoked with
   * no subcommand specified, instead of showing help. Must be a key of
   * `subCommands` (checked at compile time). See
   * `NonRunnableCommand.defaultSubCommand`.
   */
  defaultSubCommand?: DefaultSubCommandKey<TSubCommands> | undefined;
}

/**
 * Define a CLI command with type-safe arguments
 *
 * @param config - Command configuration
 * @returns A defined command with preserved type information
 *
 * @example
 * ```ts
 * import { z } from "zod";
 * import { arg, defineCommand } from "politty";
 *
 * const command = defineCommand({
 *   name: "greet",
 *   args: z.object({
 *     name: arg(z.string(), { description: "Name to greet", positional: true }),
 *     loud: arg(z.boolean().default(false), { alias: "l", description: "Use uppercase" }),
 *   }),
 *   run: (args) => {
 *     const greeting = `Hello, ${args.name}!`;
 *     console.log(args.loud ? greeting.toUpperCase() : greeting);
 *   },
 * });
 *
 * // Type of command.argsSchema is preserved as z.ZodObject<...>
 * // Type of command.run is (args: { name: string; loud: boolean }) => void
 * ```
 *
 * @example
 * ```ts
 * // With discriminated union for subcommand-like behavior
 * const command = defineCommand({
 *   name: "resource",
 *   args: z.discriminatedUnion("action", [
 *     z.object({
 *       action: z.literal("create"),
 *       name: arg(z.string(), { description: "Resource name" }),
 *     }),
 *     z.object({
 *       action: z.literal("delete"),
 *       id: arg(z.coerce.number(), { description: "Resource ID" }),
 *     }),
 *   ]),
 *   run: (args) => {
 *     if (args.action === "create") {
 *       console.log(`Creating ${args.name}`);
 *     } else {
 *       console.log(`Deleting ${args.id}`);
 *     }
 *   },
 * });
 * ```
 */
// Overload 1: with run function - returns RunnableCommand with preserved schema type
export function defineCommand<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TResult = void,
  TGlobalArgs = GlobalArgs,
  TSubCommands extends SubCommandsRecord | undefined = undefined,
>(
  config: RunnableConfig<TArgsSchema, TResult, TGlobalArgs, TSubCommands>,
): RunnableCommand<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs>, TResult>;

// Overload 2: without run function - returns NonRunnableCommand with preserved schema type
export function defineCommand<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TGlobalArgs = GlobalArgs,
  TSubCommands extends SubCommandsRecord | undefined = undefined,
>(
  config: NonRunnableConfig<TArgsSchema, TGlobalArgs, TSubCommands>,
): NonRunnableCommand<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs>>;

// Implementation
export function defineCommand<
  TArgsSchema extends ArgsSchema | undefined = undefined,
  TResult = void,
  TGlobalArgs = GlobalArgs,
  TSubCommands extends SubCommandsRecord | undefined = undefined,
>(
  config:
    | RunnableConfig<TArgsSchema, TResult, TGlobalArgs, TSubCommands>
    | NonRunnableConfig<TArgsSchema, TGlobalArgs, TSubCommands>,
): Command<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs>, TResult> {
  return {
    name: config.name,
    description: config.description,
    requiredPackages: config.requiredPackages,
    aliases: config.aliases,
    args: config.args as TArgsSchema,
    subCommands: config.subCommands,
    defaultSubCommand: config.defaultSubCommand,
    setup: config.setup,
    run: config.run,
    gracefulShutdown: config.gracefulShutdown,
    cleanup: config.cleanup,
    notes: config.notes,
    examples: config.examples,
  } as Command<TArgsSchema, ResolvedArgs<TArgsSchema, TGlobalArgs>, TResult>;
}

/**
 * Create a typed defineCommand factory with pre-bound global args type.
 * This is the recommended pattern for type-safe global options.
 * The optional second type argument types `args.$deps` (defaults to {@link Deps}).
 *
 * @example
 * ```ts
 * // global-args.ts
 * type GlobalArgsType = { verbose: boolean; config?: string };
 * export const defineAppCommand = createDefineCommand<GlobalArgsType>();
 *
 * // commands/build.ts
 * export const buildCommand = defineAppCommand({
 *   name: "build",
 *   args: z.object({ output: arg(z.string().default("dist")) }),
 *   run: (args) => {
 *     args.verbose; // typed via GlobalArgsType
 *     args.output;  // typed via local args
 *   },
 * });
 * ```
 */
export function createDefineCommand<TGlobalArgs, TDeps = Deps>(): BoundDefineCommandFn<
  TGlobalArgs,
  ArgsSchema,
  TDeps
> {
  return defineCommand as BoundDefineCommandFn<TGlobalArgs, ArgsSchema, TDeps>;
}
