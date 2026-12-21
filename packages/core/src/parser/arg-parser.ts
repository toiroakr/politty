import {
  extractFields,
  getAllAliases,
  namedFieldsInAnyVariant,
  selectDiscriminatedVariant,
  toCamelCase,
  type ExtractedFields,
  type ResolvedFieldMeta,
} from "../core/schema-extractor.js";
import { listSubCommandNamesWithAliases } from "../executor/subcommand-router.js";
import type { AnyCommand } from "../types.js";
import {
  validateCaseVariantCollisions,
  validateCrossSchemaCollisions,
  validateDuplicateAliases,
  validateDuplicateFields,
  validateDuplicateNegations,
  validatePositionalConfig,
  validateReservedAliases,
  validateReservedFieldNames,
} from "../validator/command-validator.js";
import {
  buildParserOptions,
  mergeWithPositionals,
  parseArgv,
  positionalSlotFields,
  type ParsedArgv,
} from "./argv-parser.js";
import { coerceEnvValue } from "./coerce-boolean.js";
import {
  buildGlobalFlagLookup,
  collectGlobalFlag,
  globalShortClusterLength,
  resolveGlobalLongOption,
  scanForSubcommand,
} from "./subcommand-scanner.js";

/**
 * Result of parsing CLI arguments
 */
export interface ParseResult {
  /** Help flag was requested (--help or -h) */
  helpRequested: boolean;
  /** Detailed help flag was requested (--help-all) */
  helpAllRequested: boolean;
  /** Structured (JSON) help flag was requested (--help-json) */
  helpJsonRequested: boolean;
  /** Version flag was requested (--version) */
  versionRequested: boolean;
  /** Detected subcommand name */
  subCommand?: string | undefined;
  /** Remaining args after subcommand extraction */
  remainingArgs: string[];
  /** Parsed arguments (not yet validated) */
  rawArgs: Record<string, unknown>;
  /** Positional argument values */
  positionals: string[];
  /** Arguments after -- (passed as explicit positionals) */
  rest: string[];
  /** Unknown flags that were detected */
  unknownFlags: string[];
  /** Unknown flags from the global schema portion of argv */
  unknownGlobalFlags?: string[] | undefined;
  /** Extracted fields from schema (for internal use) */
  extractedFields?: ExtractedFields | undefined;
  /** True when the args schema is a union and argv fits none of its options */
  matchesNoUnionOption?: boolean | undefined;
  /** Fields accepted as long options by the definitions that read argv (the selected union variant, if any) */
  optionFields?: ResolvedFieldMeta[] | undefined;
  /** Positional fields that took positional tokens (named positionals given as a long option excluded) */
  positionalSlotFields?: ResolvedFieldMeta[] | undefined;
  /** Raw parsed global args (before validation) */
  rawGlobalArgs?: Record<string, unknown> | undefined;
  /** Names of fields in `rawArgs` whose value came from `field.env` rather than the CLI */
  envFallbackFields?: Set<string> | undefined;
  /** Messages for options of the command given no value, or an empty one where a number is read */
  valueErrors?: string[] | undefined;
}

/**
 * Options for parseArgs
 */
export interface ParseArgsOptions {
  /** Skip command definition validation (useful in production where tests already verified) */
  skipValidation?: boolean | undefined;
  /** Extracted fields from global args schema */
  globalExtracted?: ExtractedFields | undefined;
  /** Whether a prompt resolver may still fill required arguments missing from argv */
  promptAvailable?: boolean | undefined;
  /** Names of arguments already given as global flags before this command */
  inheritedNames?: ReadonlySet<string> | undefined;
  /**
   * Called once argv reads as a leaf command's own (no help, version or
   * subcommand to descend into, and the command is not a group), before any
   * environment variable fallback.
   * Receives the global option values this level's argv carries.
   */
  beforeEnvFallback?: ((rawGlobalArgs: Record<string, unknown> | undefined) => void) | undefined;
}

/**
 * Parse CLI arguments for a command
 *
 * @param argv - Command line arguments
 * @param command - The command to parse for
 * @param options - Parse options
 * @returns Parse result
 */
export function parseArgs(
  argv: string[],
  command: AnyCommand,
  options: ParseArgsOptions = {},
): ParseResult {
  // Check for subcommand FIRST (before help/version)
  // This ensures `cmd subcmd --help` shows subcmd's help, not cmd's help
  const subCommandNameSet = listSubCommandNamesWithAliases(command);
  const subCommandNames = [...subCommandNameSet];
  const hasSubCommands = subCommandNames.length > 0;
  const isGroup = hasSubCommands && !command.run;

  if (hasSubCommands && argv.length > 0) {
    // When global args schema is provided, use the scanner to skip over global flags
    if (options.globalExtracted) {
      const scanResult = scanForSubcommand(argv, subCommandNames, options.globalExtracted);
      if (scanResult.subCommandIndex >= 0) {
        // Parse global args from tokens before the subcommand
        const rawGlobalArgs = parseGlobalArgs(
          scanResult.globalTokensBefore,
          options.globalExtracted,
        );
        // Remaining args = global tokens after subcommand + tokens after subcommand
        // Global flags after subcommand will be parsed when the leaf command is reached
        return {
          helpRequested: false,
          helpAllRequested: false,
          helpJsonRequested: false,
          versionRequested: false,
          subCommand: argv[scanResult.subCommandIndex],
          remainingArgs: scanResult.tokensAfterSubcommand,
          rawArgs: {},
          positionals: [],
          rest: [],
          unknownFlags: scanResult.suppressedTokens,
          unknownGlobalFlags: scanResult.suppressedTokens,
          rawGlobalArgs,
        };
      }
    } else {
      const firstArg = argv[0];
      // Only treat as subcommand if it doesn't start with '-' (not a flag)
      if (firstArg && !firstArg.startsWith("-") && subCommandNameSet.has(firstArg)) {
        return {
          helpRequested: false,
          helpAllRequested: false,
          helpJsonRequested: false,
          versionRequested: false,
          subCommand: firstArg,
          remainingArgs: argv.slice(1),
          rawArgs: {},
          positionals: [],
          rest: [],
          unknownFlags: [],
        };
      }
    }
  }

  // Extract fields from schema and validate BEFORE checking help flags
  // This ensures validation errors are thrown even when --help is used
  let extracted: ExtractedFields | undefined;
  if (command.args) {
    extracted = extractFields(command.args);
    // Only validate if not skipped (tests can pre-validate, production can skip)
    if (!options.skipValidation) {
      validateDuplicateFields(extracted);
      validateCaseVariantCollisions(extracted);
      validateDuplicateAliases(extracted);
      validateDuplicateNegations(extracted);
      validatePositionalConfig(extracted);
      validateReservedAliases(extracted, hasSubCommands);
      validateReservedFieldNames(extracted);
      if (options.globalExtracted) {
        validateCrossSchemaCollisions(options.globalExtracted, extracted);
      }
    }
  }

  // When global args are defined, separate global flags from command-local args.
  // Do this before help/version handling so suppressed global negations still
  // honor the global unknownKeysMode instead of being bypassed by early help.
  let commandArgv = argv;
  let rawGlobalArgs: Record<string, unknown> | undefined;
  let suppressedGlobalFlags: string[] = [];
  if (options.globalExtracted) {
    const namedFields = extracted ? namedFieldsInAnyVariant(extracted) : [];
    const namedNames = new Set(namedFields.map((f) => f.name));
    const { separated, globalParsed, suppressedTokens } = separateGlobalArgs(
      argv,
      options.globalExtracted,
      extracted && {
        ...extracted,
        fields: [...namedFields, ...extracted.fields.filter((f) => !namedNames.has(f.name))],
      },
    );
    commandArgv = separated;
    rawGlobalArgs = globalParsed;
    suppressedGlobalFlags = suppressedTokens;
  }

  // Check for help/version flags only when no subcommand is detected.
  // -h/-H are treated as --help/--help-all unless explicitly overridden by user.
  // Note: only the current command's overrideBuiltinAlias is checked here.
  // Global options with alias 'h'/'H' do not participate in this override check.
  // Tokens after `--` are pure positionals, so help/version flags appearing
  // there (e.g. `mycli __complete --shell bash -- foo --help`) must not
  // trigger the help/version branch.
  const { helpRequested, helpAllRequested, helpJsonRequested, versionRequested } =
    scanInformationalFlags(argv, extracted);

  if (helpRequested || helpAllRequested || helpJsonRequested || versionRequested) {
    return {
      helpRequested,
      helpAllRequested,
      helpJsonRequested,
      versionRequested,
      subCommand: undefined,
      remainingArgs: [],
      rawArgs: {},
      positionals: [],
      rest: [],
      unknownFlags: [],
      unknownGlobalFlags: suppressedGlobalFlags,
      rawGlobalArgs,
    };
  }

  if (!isGroup) options.beforeEnvFallback?.(rawGlobalArgs);

  // If no schema, split on -- manually so that flag-like tokens (e.g. `-x stray`)
  // are not silently consumed by the parser; everything before -- is a positional,
  // except that a command group takes no positional of its own, so its flag-like
  // tokens are unknown flags.
  if (!extracted) {
    const ddIdx = commandArgv.indexOf("--");
    const tokens = ddIdx >= 0 ? commandArgv.slice(0, ddIdx) : commandArgv;
    const rest = ddIdx >= 0 ? commandArgv.slice(ddIdx + 1) : [];
    const isGroupFlag = (token: string): boolean =>
      isGroup && token.startsWith("-") && token !== "-";
    const globalNames = new Set(
      options.globalExtracted?.fields.flatMap((f) => [f.name, f.cliName, ...getAllAliases(f)]),
    );
    const globalParserOptions = options.globalExtracted
      ? buildParserOptions(options.globalExtracted)
      : {};
    const unknownFlags = tokens
      .filter(isGroupFlag)
      .flatMap((token) => Object.keys(parseArgv([token], globalParserOptions).options))
      .filter((name) => !globalNames.has(name));
    return {
      helpRequested: false,
      helpAllRequested: false,
      helpJsonRequested: false,
      versionRequested: false,
      subCommand: undefined,
      remainingArgs: [],
      rawArgs: {},
      positionals: tokens.filter((token) => !isGroupFlag(token)),
      rest,
      unknownFlags,
      unknownGlobalFlags: suppressedGlobalFlags,
      rawGlobalArgs,
    };
  }

  const argvFields = selectArgvFields(extracted, commandArgv, {
    promptAvailable: options.promptAvailable === true,
    inheritedNames: options.inheritedNames ?? new Set(),
  });
  if (!argvFields) {
    return {
      helpRequested: false,
      helpAllRequested: false,
      helpJsonRequested: false,
      versionRequested: false,
      subCommand: undefined,
      remainingArgs: [],
      rawArgs: {},
      positionals: [],
      rest: [],
      unknownFlags: [],
      unknownGlobalFlags: suppressedGlobalFlags,
      extractedFields: extracted,
      matchesNoUnionOption: true,
      rawGlobalArgs,
    };
  }

  // Build parser options from extracted fields
  const parserOptions = buildParserOptions(argvFields);

  // Parse argv. A group does not read the token after an unknown flag as its
  // value, so a subcommand name or a typo of one there stays a positional.
  const parsed = parseArgv(commandArgv, { ...parserOptions, unknownFlagsTakeNoValue: isGroup });

  // Merge with positionals
  const rawArgs = mergeWithPositionals(parsed, argvFields);

  const envFallbackFields = applyEnvFallbacks(rawArgs, argvFields);

  // Detect unknown flags
  const optionFields = argvFields.fields.filter((f) => f.named);
  const knownFlags = new Set(optionFields.map((f) => f.name));
  const knownCliNames = new Set(optionFields.map((f) => f.cliName));
  const knownAliases = new Set<string>();
  for (const f of optionFields) {
    for (const alias of getAllAliases(f)) knownAliases.add(alias);
  }

  // Also consider global flags as known
  if (options.globalExtracted) {
    for (const f of options.globalExtracted.fields) {
      knownFlags.add(f.name);
      knownCliNames.add(f.cliName);
      for (const alias of getAllAliases(f)) knownAliases.add(alias);
    }
  }

  const unknownFlags: string[] = [];

  for (const key of Object.keys(parsed.options)) {
    if (!knownFlags.has(key) && !knownCliNames.has(key) && !knownAliases.has(key)) {
      unknownFlags.push(key);
    }
  }

  return {
    helpRequested: false,
    helpAllRequested: false,
    helpJsonRequested: false,
    versionRequested: false,
    subCommand: undefined,
    remainingArgs: [],
    rawArgs,
    positionals: parsed.positionals,
    rest: parsed.rest,
    unknownFlags,
    unknownGlobalFlags: suppressedGlobalFlags,
    extractedFields: extracted,
    optionFields,
    positionalSlotFields: positionalSlotFields(argvFields, parsed.options),
    rawGlobalArgs,
    envFallbackFields,
    valueErrors: valueErrorsFor(extracted, commandArgv, () =>
      valueOptionErrors(parsed, argvFields),
    ),
  };
}

/**
 * A union takes the input when any of its options does, so an error counts
 * only when every option raises it: `--limit=` is an empty number for one
 * option but a valid empty string for another. Reading argv with each option's
 * own definitions keeps the error from depending on which option the tokens
 * were read with.
 */
function valueErrorsFor(
  extracted: ExtractedFields,
  argv: string[],
  ofSelected: () => string[],
): string[] {
  if (!extracted.unionOptions) return ofSelected();
  const perOption = extracted.unionOptions.map((option) =>
    valueErrorsFor(option, argv, () =>
      valueOptionErrors(parseArgv(argv, buildParserOptions(option)), option),
    ),
  );
  return perOption.reduce<string[]>(
    (common, errors) => common.filter((e) => errors.includes(e)),
    perOption[0] ?? [],
  );
}

/**
 * Options of a string or number field that argv left without a value, which
 * `parseArgv` reads as `true`, and an empty value for a number, which a
 * coercing schema reads as 0, as it does a value of only spaces. Fields of other types may take `true`, and
 * arrays are left alone because their element type is not known here.
 */
function valueOptionErrors(parsed: ParsedArgv, extracted: ExtractedFields): string[] {
  const errors: string[] = [];
  for (const field of extracted.fields) {
    if (!field.named) continue;
    const option = `--${field.cliName}`;
    if (field.type !== "string" && field.type !== "number") continue;
    if (parsed.missingValues?.includes(field.name)) {
      errors.push(`Option ${option} requires a value.`);
    } else if (field.type === "number" && isBlank(parsed.options[field.name])) {
      errors.push(`Option ${option} requires a number, but its value is empty.`);
    }
  }
  return errors;
}

function isBlank(value: unknown): boolean {
  return typeof value === "string" && value.trim() === "";
}

/**
 * Fields that decide how argv is read. Variants may define the same argument
 * (the discriminator included) differently, so a discriminated union reads
 * argv with the variant whose own definitions read its discriminator value
 * (`undefined` when a variant reads another variant's value instead), and a
 * union with the first option whose definitions fit the tokens (`undefined`
 * when none fits); otherwise it is every extracted field. A required argument
 * already given as a global flag before this command counts as present, and
 * when a prompt resolver may fill missing required arguments, a union falls
 * back to the only option the tokens fit apart from those arguments.
 */
function selectArgvFields(
  extracted: ExtractedFields,
  argv: string[],
  context: { promptAvailable: boolean; inheritedNames: ReadonlySet<string> },
): ExtractedFields | undefined {
  const { discriminator, variants, unionOptions } = extracted;
  if (discriminator && variants) {
    const readValues = (fields: ExtractedFields): Record<string, unknown> => {
      const values = mergeWithPositionals(parseArgv(argv, buildParserOptions(fields)), fields);
      applyEnvFallbacks(values, fields);
      return values;
    };
    const selected = selectDiscriminatedVariant(extracted, readValues);
    if (selected !== extracted) return selected;
    const readsAnotherVariant = variants.some((v) => {
      const values = readValues({ ...extracted, fields: v.fields });
      return selectDiscriminatedVariant(extracted, () => values) !== extracted;
    });
    return readsAnotherVariant ? undefined : extracted;
  }
  if (unionOptions) {
    const options = unionOptions.flatMap((option) => {
      const selected = selectArgvFields(option, argv, context);
      return selected ? [selected] : [];
    });
    const promptable = context.promptAvailable
      ? options.filter((o) => fitsArgv(o, argv, undefined))
      : [];
    const option =
      options.find((o) => fitsArgv(o, argv, context.inheritedNames)) ??
      (promptable.length === 1 ? promptable[0] : undefined);
    return option && { ...extracted, fields: option.fields };
  }
  return extracted;
}

/**
 * Fill arguments missing from argv with their environment variables; the
 * first defined variable of a field wins.
 *
 * @returns Names of the fields filled from an environment variable
 */
export function applyEnvFallbacks(
  rawArgs: Record<string, unknown>,
  extracted: ExtractedFields,
): Set<string> {
  const filled = new Set<string>();
  for (const field of extracted.fields) {
    if (!field.env || rawArgs[field.name] !== undefined) continue;
    for (const envName of [field.env].flat()) {
      const envValue = process.env[envName];
      if (envValue !== undefined) {
        rawArgs[field.name] = coerceEnvValue(envValue, field.type);
        filled.add(field.name);
        break;
      }
    }
  }
  return filled;
}

/**
 * Whether argv reads cleanly with these fields alone: every long or short
 * option is one they accept, no positional token is left over, and (unless
 * `presentNames` is `undefined`) every required argument gets a value from
 * argv, its environment variable, or `presentNames`. A long option given
 * without a value is not a value for a non-boolean argument.
 */
function fitsArgv(
  extracted: ExtractedFields,
  argv: string[],
  presentNames: ReadonlySet<string> | undefined,
): boolean {
  const parsed = parseArgv(argv, buildParserOptions(extracted));
  const optionFields = extracted.fields.filter((f) => f.named);
  const accepted = new Set(optionFields.flatMap((f) => [f.name, f.cliName, ...getAllAliases(f)]));
  if (Object.keys(parsed.options).some((key) => !accepted.has(key))) return false;

  const slots = positionalSlotFields(extracted, parsed.options);
  const tokenCount = parsed.positionals.length + parsed.rest.length;
  if (!slots.some((f) => f.type === "array") && tokenCount > slots.length) return false;

  const rawArgs = mergeWithPositionals(parsed, extracted);
  const valueless = (f: ResolvedFieldMeta) =>
    f.type !== "boolean" && [rawArgs[f.name]].flat().includes(true);
  if (extracted.fields.some(valueless)) return false;
  if (presentNames === undefined) return true;
  applyEnvFallbacks(rawArgs, extracted);
  return extracted.fields.every(
    (f) => !f.required || rawArgs[f.name] !== undefined || presentNames.has(f.name),
  );
}

/**
 * Parse global args from a list of tokens (e.g., tokens before the subcommand).
 * Env fallbacks are applied later in the runner on the accumulated global args.
 */
function parseGlobalArgs(
  tokens: string[],
  globalExtracted: ExtractedFields,
): Record<string, unknown> {
  if (tokens.length === 0) return {};

  const parserOptions = buildParserOptions(globalExtracted);
  const parsed = parseArgv(tokens, parserOptions);
  return mergeWithPositionals(parsed, globalExtracted);
}

/**
 * Find the help and version flags in argv. -h/-H are treated as --help/--help-all
 * unless an option of `extracted` overrides them. Tokens after `--` are pure
 * positionals, so help/version flags appearing there (e.g.
 * `mycli __complete --shell bash -- foo --help`) are ignored.
 */
export function scanInformationalFlags(
  argv: readonly string[],
  extracted?: ExtractedFields,
): {
  helpRequested: boolean;
  helpAllRequested: boolean;
  helpJsonRequested: boolean;
  versionRequested: boolean;
} {
  const ddIdx = argv.indexOf("--");
  const flagScanArgv = ddIdx >= 0 ? argv.slice(0, ddIdx) : argv;
  const hasUserDefinedH =
    extracted?.fields.some(
      (f) => f.overrideBuiltinAlias === true && getAllAliases(f).includes("H"),
    ) ?? false;
  const hasUserDefinedh =
    extracted?.fields.some(
      (f) => f.overrideBuiltinAlias === true && getAllAliases(f).includes("h"),
    ) ?? false;
  const helpAllRequested =
    flagScanArgv.includes("--help-all") || (!hasUserDefinedH && flagScanArgv.includes("-H"));
  // --help-json has no short alias, so it needs no overrideBuiltinAlias check.
  const helpJsonRequested = flagScanArgv.includes("--help-json");
  const helpRequested =
    !helpAllRequested &&
    !helpJsonRequested &&
    (flagScanArgv.includes("--help") || (!hasUserDefinedh && flagScanArgv.includes("-h")));
  const versionRequested = flagScanArgv.includes("--version");
  return { helpRequested, helpAllRequested, helpJsonRequested, versionRequested };
}

/**
 * Read the global options from argv without knowing the command, wherever they
 * sit relative to a subcommand name. Nothing after `--` is read, and tokens
 * that are not global options are ignored.
 *
 * The result is the raw parse of the tokens: no schema validation, no defaults
 * and no schema-level coercion. An option that is not given has no key,
 * `["--n", "5"]` gives `{ n: "5" }`, an option that takes a value but is given
 * none (`--profile` at the end, or before another option) gives `true`, and the
 * last of repeated options wins unless the field is an array. Only an explicit
 * boolean literal is normalized (`--json=false` gives `{ json: false }`).
 *
 * A short-option bundle is read only when every letter in it is a global option
 * (letters taken as an attached value, as `x` in `-ex`, are not option letters);
 * otherwise the whole bundle is ignored, so `-xj` gives `{}` where `-x -j` gives
 * `{ json: true }`.
 *
 * Because the command is not known, a token after the subcommand name that
 * the command defines with the same alias as a global option is still read as
 * the global one (`deploy -p 8080` is `{ profile: "8080" }` even when the
 * command's `port` has the alias `-p`), where a full parse gives it to the
 * command. A token before the subcommand name is the global option in both
 * (`-p 8080 deploy`). A field name declared in both the global and the command
 * schema is rejected by a full parse, not overridden. Use it to decide what to
 * do before the command is resolved, and read the validated global options from
 * the command run.
 *
 * @param argv - Tokens after the executable and script path, such as `process.argv.slice(2)`
 * @param globalExtracted - Global fields, from `extractFields`
 * @returns The global options present in argv, by field name
 */
export function extractGlobalArgs(
  argv: readonly string[],
  globalExtracted: ExtractedFields,
): Record<string, unknown> {
  return separateGlobalArgs([...argv], globalExtracted).globalParsed;
}

/**
 * Separate global flags from command-local args in argv.
 * Global flags mixed with command args (e.g., `build --verbose --output dist`)
 * are extracted and returned separately.
 * When a flag is defined in both global and local schemas, the local definition
 * takes precedence (the flag stays in the command tokens).
 *
 * Note: Combined short flags (e.g., `-vq`, `-vn5`) are recognized as global
 * only when every option in them is global; a mix of global and local options
 * is left to the command-local `parseArgv`.
 */
function separateGlobalArgs(
  argv: string[],
  globalExtracted: ExtractedFields,
  localExtracted?: ExtractedFields,
): { separated: string[]; globalParsed: Record<string, unknown>; suppressedTokens: string[] } {
  const lookup = buildGlobalFlagLookup(globalExtracted);

  // Local schema fields for collision detection: local takes precedence.
  // Collect field names, CLI names, and aliasMap keys (which include implicit
  // camelCase variants of hyphenated names/aliases) so that e.g. `--toBe` is
  // correctly recognised as local when `alias: "to-be"`, and `--fooBar` is
  // recognised as local when the field is named `fooBar` (cliName `foo-bar`).
  const localFieldNames = new Set(localExtracted?.fields.map((f) => f.name) ?? []);
  const localCliNames = new Set(localExtracted?.fields.map((f) => f.cliName) ?? []);
  const localParserOptions = localExtracted ? buildParserOptions(localExtracted) : undefined;
  const localAliasMapKeys = new Set(localParserOptions?.aliasMap?.keys() ?? []);
  const localNegationMapKeys = new Set(localParserOptions?.negationMap?.keys() ?? []);
  const localDefaultNegationKeys = new Set<string>();
  for (const field of localExtracted?.fields ?? []) {
    if (field.type !== "boolean" || field.negation !== true) continue;
    for (const name of [field.cliName, ...getAllAliases(field)]) {
      const kebab = `no-${name}`;
      localDefaultNegationKeys.add(kebab);
      localDefaultNegationKeys.add(toCamelCase(kebab));
    }
  }

  const globalTokens: string[] = [];
  const commandTokens: string[] = [];
  const suppressedTokens: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg === "--") {
      commandTokens.push(...argv.slice(i));
      break;
    }

    // Long option
    if (arg.startsWith("--")) {
      const { resolvedName, withoutDashes, isNegated, isGlobal, isSuppressedNegation } =
        resolveGlobalLongOption(arg, lookup);
      // Use resolvedName for local collision check so that both default
      // (`--no-cache` → cache) and custom (`--disable-cache` → cache)
      // negation forms shadow correctly when `cache` is defined locally.
      const flagName = resolvedName;

      // If also defined locally (field name, cliName, alias, or their camelCase
      // variants), let the local parser handle it
      const isLocalCollision =
        localFieldNames.has(withoutDashes) ||
        localFieldNames.has(flagName) ||
        localCliNames.has(withoutDashes) ||
        localCliNames.has(flagName) ||
        localAliasMapKeys.has(withoutDashes) ||
        localAliasMapKeys.has(flagName) ||
        localNegationMapKeys.has(withoutDashes) ||
        localNegationMapKeys.has(flagName) ||
        localDefaultNegationKeys.has(withoutDashes);

      if (isGlobal && !isLocalCollision) {
        // collectGlobalFlag returns 1 or 2; subtract 1 because the for-loop increments
        i +=
          collectGlobalFlag(argv, i, resolvedName, isNegated, lookup.booleanFlags, globalTokens) -
          1;
        continue;
      }

      if (isSuppressedNegation && !isLocalCollision) {
        suppressedTokens.push(withoutDashes);
        continue;
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      // Short option
      const withoutDash = arg.includes("=") ? arg.slice(1, arg.indexOf("=")) : arg.slice(1);

      if (withoutDash.length === 1) {
        const resolvedName = lookup.aliasMap.get(withoutDash) ?? withoutDash;
        const isKnownGlobal = lookup.aliases.has(withoutDash) || lookup.flagNames.has(resolvedName);

        // If also defined locally, let the local parser handle it
        if (isKnownGlobal && !localAliasMapKeys.has(withoutDash)) {
          i +=
            collectGlobalFlag(argv, i, resolvedName, false, lookup.booleanFlags, globalTokens) - 1;
          continue;
        }
      }

      const clusterLength = globalShortClusterLength(argv, i, lookup, (name) =>
        localAliasMapKeys.has(name),
      );
      if (clusterLength > 0) {
        globalTokens.push(...argv.slice(i, i + clusterLength));
        i += clusterLength - 1;
        continue;
      }
    }

    // Positional, local flag, or unknown flag: leave in command tokens
    commandTokens.push(arg);
  }

  const globalParsed = parseGlobalArgs(globalTokens, globalExtracted);
  return { separated: commandTokens, globalParsed, suppressedTokens };
}
