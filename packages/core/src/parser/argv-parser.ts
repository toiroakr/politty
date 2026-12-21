import {
  getAllAliases,
  toCamelCase,
  type ExtractedFields,
  type ResolvedFieldMeta,
} from "../core/schema-extractor.js";
import { coerceBoolean } from "./coerce-boolean.js";
import { resolveLongOption, type LongOptionLookup } from "./long-option-resolver.js";

/**
 * Parsed arguments result
 */
export interface ParsedArgv {
  /** Named options (--flag, -f) */
  options: Record<string, unknown>;
  /** Positional arguments */
  positionals: string[];
  /** Arguments after -- */
  rest: string[];
  /**
   * Value options (`valueFlags`) that were given no value, by option name. Each
   * still holds `true` in `options`; a later value for the same option removes
   * its name. Absent when there are none.
   */
  missingValues?: string[];
}

/**
 * Parser options
 */
export interface ParserOptions {
  /** Alias map (short -> long) */
  aliasMap?: Map<string, string>;
  /** Boolean flags (no value expected) */
  booleanFlags?: Set<string>;
  /** Array flags (can be repeated) */
  arrayFlags?: Set<string>;
  /**
   * Named options that take a value. In combined short options such an
   * option takes the rest of the token as its value (`-ac5`), or the next
   * token when it ends the token (`-ac 5`).
   */
  valueFlags?: Set<string>;
  /**
   * All known canonical option names (as defined in the schema).
   * Used to disambiguate negation: when `--no-flag` or `--noFlag` matches
   * a name in this set, it is treated as a regular option rather than
   * boolean negation of `flag`.
   */
  definedNames?: Set<string>;
  /**
   * Map from a custom negation CLI name (and camelCase variant) to the
   * canonical field name. Used to recognize user-defined boolean negation
   * options (e.g. `--disable-cache` → `{ cache: false }`).
   */
  negationMap?: Map<string, string>;
  /**
   * Canonical field names whose default `--no-<name>` / `--no<Name>`
   * negation forms are suppressed. When omitted, every field in
   * `booleanFlags` has default negation suppressed.
   */
  defaultNegationDisabledFields?: Set<string>;
  /**
   * When true, an option whose resolved name is not in `definedNames` never
   * takes the next token as its value, so the token stays a positional.
   */
  unknownFlagsTakeNoValue?: boolean;
}

/**
 * Matches tokens that look like a negative number (e.g. "-5", "-5.2", "-.5"),
 * as opposed to another flag. Used to decide whether a dash-prefixed token
 * should still be consumed as a value-taking option's value.
 */
const NEGATIVE_NUMBER_PATTERN = /^-\.?\d/;

/**
 * Check whether the token after a value-taking option is read as its value.
 * A dash-prefixed token is read so only when it is a lone `-` (the
 * conventional stdin/stdout name, e.g. `--out -`) or looks like a negative
 * number (e.g. `--count -5`); other dash-prefixed tokens (`--`, other flags) are
 * options of their own, so they aren't silently swallowed as a literal value.
 * Argv scanners and the completion context parser share this with
 * {@link parseArgv} so that they skip the same tokens.
 */
export function isOptionValue(token: string): boolean {
  return !token.startsWith("-") || token === "-" || NEGATIVE_NUMBER_PATTERN.test(token);
}

/**
 * Check if a token is combined short options (e.g. "-ab", "-ac5"). A token
 * with `=` is read as `-name=value` instead.
 */
export function isShortCluster(token: string): boolean {
  return (
    token.startsWith("-") && !token.startsWith("--") && token.length > 2 && !token.includes("=")
  );
}

/**
 * Split combined short options (`abc` of `-abc`) at the first option that
 * takes a value.
 *
 * @param cluster - The token without its leading dash
 * @param takesValue - Whether a short option name takes a value
 * @returns The flags before that option, and that option with the rest of the
 *   token as its value (`undefined` when it ends the token)
 */
export function splitShortCluster(
  cluster: string,
  takesValue: (name: string) => boolean,
): { flags: string[]; valueOption: { name: string; value: string | undefined } | undefined } {
  const chars = Array.from(cluster);
  const index = chars.findIndex(takesValue);
  if (index === -1) return { flags: chars, valueOption: undefined };
  const value = chars.slice(index + 1).join("");
  return {
    flags: chars.slice(0, index),
    valueOption: { name: chars[index]!, value: value === "" ? undefined : value },
  };
}

/**
 * Parse argv into a flat record
 *
 * Supports:
 * - Long options: --flag, --flag=value, --flag value
 * - Short options: -f, -f=value, -f value
 * - Combined short options: -abc (treated as -a -b -c, except that an option
 *   in `valueFlags` takes the rest of the token, or the next token, as its value)
 * - Positional arguments
 * - -- to stop parsing options
 * - Boolean negation: --no-flag, --noFlag (requires `booleanFlags` and `negation: true`)
 *
 * **Note:** When using negation detection (`--noFlag` / `--no-flag`),
 * supply `definedNames` so that options whose names happen to start with
 * "no" (e.g. `noDryRun`) are not mistaken for negation of another flag.
 * Without `definedNames`, all `--noX` forms matching a boolean flag will
 * be treated as negation.
 *
 * @param argv - Command line arguments
 * @param options - Parser options
 * @returns Parsed arguments
 */
export function parseArgv(argv: string[], options: ParserOptions = {}): ParsedArgv {
  const {
    aliasMap = new Map(),
    booleanFlags = new Set(),
    arrayFlags = new Set(),
    valueFlags = new Set(),
    definedNames = new Set(),
    negationMap = new Map(),
    defaultNegationDisabledFields: configuredDefaultNegationDisabledFields,
    unknownFlagsTakeNoValue = false,
  } = options;
  const defaultNegationDisabledFields =
    configuredDefaultNegationDisabledFields ?? new Set(booleanFlags);
  const takesNoValue = (resolvedName: string): boolean =>
    booleanFlags.has(resolvedName) || (unknownFlagsTakeNoValue && !definedNames.has(resolvedName));

  const longOptionLookup: LongOptionLookup = {
    aliasMap,
    booleanFlags,
    definedNames,
    negationMap,
    defaultNegationDisabledFields,
  };

  const result: ParsedArgv = {
    options: {},
    positionals: [],
    rest: [],
  };

  let i = 0;
  let stopParsing = false;
  const missingValues = new Set<string>();

  const setOption = (name: string, value: unknown) => {
    // Resolve alias
    const resolvedName = aliasMap.get(name) ?? name;

    if (arrayFlags.has(resolvedName)) {
      // Array flag: accumulate values
      const existing = result.options[resolvedName];
      if (Array.isArray(existing)) {
        existing.push(value);
      } else if (existing !== undefined) {
        result.options[resolvedName] = [existing, value];
      } else {
        result.options[resolvedName] = [value];
      }
    } else {
      result.options[resolvedName] = value;
      if (value !== true) missingValues.delete(resolvedName);
    }
  };

  // Set a value-taking option from the next arg and step past both. A next
  // arg that is not read as a value (see `isOptionValue`) is left for the
  // next iteration to parse as its own option.
  const setOptionFromNextArg = (name: string) => {
    const nextArg = argv[i + 1];
    if (nextArg !== undefined && isOptionValue(nextArg)) {
      setOption(name, nextArg);
      i += 2;
    } else {
      // No value provided, treat as true
      setOption(name, true);
      const resolvedName = aliasMap.get(name) ?? name;
      if (valueFlags.has(resolvedName)) missingValues.add(resolvedName);
      i++;
    }
  };

  while (i < argv.length) {
    const arg = argv[i]!;

    // Stop parsing after --
    if (stopParsing) {
      result.rest.push(arg);
      i++;
      continue;
    }

    // Check for --
    if (arg === "--") {
      stopParsing = true;
      i++;
      continue;
    }

    // Long option: --flag or --flag=value
    if (arg.startsWith("--")) {
      const withoutDashes = arg.slice(2);

      const resolution = resolveLongOption(arg, longOptionLookup);
      if (resolution.isSuppressedNegation) {
        setOption(resolution.withoutDashes, true);
        i++;
        continue;
      }
      if (resolution.isNegated) {
        setOption(resolution.resolvedName, false);
        i++;
        continue;
      }

      const eqIndex = withoutDashes.indexOf("=");
      if (eqIndex !== -1) {
        // --flag=value
        const name = withoutDashes.slice(0, eqIndex);
        const value = withoutDashes.slice(eqIndex + 1);
        const resolvedName = aliasMap.get(name) ?? name;
        setOption(name, booleanFlags.has(resolvedName) ? coerceBoolean(value) : value);
        i++;
      } else {
        // --flag or --flag value
        const name = withoutDashes;
        const resolvedName = aliasMap.get(name) ?? name;

        if (takesNoValue(resolvedName)) {
          // Boolean flag: no value expected
          setOption(name, true);
          i++;
        } else {
          setOptionFromNextArg(name);
        }
      }
      continue;
    }

    // Short option: -f or -f=value or -abc
    if (arg.startsWith("-") && arg.length > 1 && !arg.startsWith("--")) {
      const withoutDash = arg.slice(1);

      const eqIndex = withoutDash.indexOf("=");
      if (eqIndex !== -1) {
        // -f=value
        const name = withoutDash.slice(0, eqIndex);
        const value = withoutDash.slice(eqIndex + 1);
        const resolvedName = aliasMap.get(name) ?? name;
        setOption(name, booleanFlags.has(resolvedName) ? coerceBoolean(value) : value);
        i++;
      } else if (withoutDash.length === 1) {
        // Single short option: -f
        const name = withoutDash;
        const resolvedName = aliasMap.get(name) ?? name;

        if (takesNoValue(resolvedName)) {
          setOption(name, true);
          i++;
        } else {
          setOptionFromNextArg(name);
        }
      } else {
        // Combined short options: -abc
        // Treat each character as a boolean flag up to one that takes a value
        const { flags, valueOption } = splitShortCluster(withoutDash, (char) =>
          valueFlags.has(aliasMap.get(char) ?? char),
        );
        for (const char of flags) {
          setOption(char, true);
        }
        if (!valueOption) {
          i++;
        } else if (valueOption.value === undefined) {
          setOptionFromNextArg(valueOption.name);
        } else {
          setOption(valueOption.name, valueOption.value);
          i++;
        }
      }
      continue;
    }

    // Positional argument
    result.positionals.push(arg);
    i++;
  }

  if (missingValues.size > 0) result.missingValues = [...missingValues];
  return result;
}

/**
 * Build parser options from extracted fields
 */
export function buildParserOptions(extracted: ExtractedFields): ParserOptions {
  const aliasMap = new Map<string, string>();
  const booleanFlags = new Set<string>();
  const arrayFlags = new Set<string>();
  const valueFlags = new Set<string>();
  const definedNames = new Set<string>();
  const negationMap = new Map<string, string>();
  const defaultNegationDisabledFields = new Set<string>();

  // First pass: collect all canonical field names
  for (const field of extracted.fields) {
    definedNames.add(field.name);
  }

  for (const field of extracted.fields) {
    if (!field.named) continue;

    // Map kebab-case CLI name to camelCase field name
    // e.g., "dry-run" → "dryRun"
    if (field.cliName !== field.name) {
      aliasMap.set(field.cliName, field.name);
    }

    for (const alias of getAllAliases(field)) {
      aliasMap.set(alias, field.name);

      // For long aliases (multi-character with hyphens), also accept the
      // camelCase variant so users can type `--toBe` for `alias: "to-be"`.
      if (alias.length > 1 && alias.includes("-")) {
        const camelAlias = toCamelCase(alias);
        if (camelAlias !== alias && !definedNames.has(camelAlias) && !aliasMap.has(camelAlias)) {
          aliasMap.set(camelAlias, field.name);
        }
      }
    }

    // Map camelCase variant to field name for kebab-case field names
    // e.g., field "dry-run" → aliasMap("dryRun", "dry-run")
    // Only add if it doesn't collide with any existing field name or already-registered alias
    const camelVariant = toCamelCase(field.name);
    if (
      camelVariant !== field.name &&
      !definedNames.has(camelVariant) &&
      !aliasMap.has(camelVariant)
    ) {
      aliasMap.set(camelVariant, field.name);
    }

    if (field.type === "boolean") {
      booleanFlags.add(field.name);
    } else {
      valueFlags.add(field.name);
    }

    if (field.type === "array") {
      arrayFlags.add(field.name);
    }

    // Register negation behavior for boolean fields.
    //   - string: accept only the custom name.
    //   - true:   accept the default `--no-X` form.
    //   - false / undefined: suppress the default `--no-X` form.
    if (field.type === "boolean" && field.negation !== true) {
      defaultNegationDisabledFields.add(field.name);
      if (typeof field.negation === "string") {
        negationMap.set(field.negation, field.name);
        // Also accept the camelCase variant if the negation name is hyphenated
        if (field.negation.includes("-")) {
          const camelNegation = toCamelCase(field.negation);
          if (camelNegation !== field.negation) {
            negationMap.set(camelNegation, field.name);
          }
        }
      }
    }
  }

  return {
    aliasMap,
    booleanFlags,
    arrayFlags,
    valueFlags,
    definedNames,
    negationMap,
    defaultNegationDisabledFields,
  };
}

/**
 * Merge parsed argv with positional fields to create a flat record
 */
/**
 * Positional fields that take a positional token, in definition order.
 * A named positional given as a long option leaves its token to the next one.
 *
 * @param extracted - Extracted fields
 * @param options - Option values parsed so far, keyed by field name
 * @returns Positional fields that consume positional tokens
 */
export function positionalSlotFields(
  extracted: ExtractedFields,
  options: Record<string, unknown>,
): ResolvedFieldMeta[] {
  return extracted.fields.filter(
    (f) => f.positional && !(f.named && Object.hasOwn(options, f.name)),
  );
}

export function mergeWithPositionals(
  parsed: ParsedArgv,
  extracted: ExtractedFields,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...parsed.options };

  // Assign positional arguments to their fields
  const positionalFields = extracted.fields.filter((f) => f.positional);

  // Combine positionals with rest args (after --) for assignment
  const allPositionals =
    parsed.rest.length > 0 ? [...parsed.positionals, ...parsed.rest] : parsed.positionals;

  for (const field of positionalFields) {
    if (!field.named) delete result[field.name];
  }

  let positionalIndex = 0;
  for (const field of positionalSlotFields(extracted, parsed.options)) {
    if (positionalIndex >= allPositionals.length) {
      break;
    }

    if (field.type === "array") {
      // Array positional consumes all remaining positionals (including rest args after --)
      result[field.name] = allPositionals.slice(positionalIndex);
      break; // No more positionals can follow (validated by validatePositionalConfig)
    } else {
      result[field.name] = allPositionals[positionalIndex]!;
      positionalIndex++;
    }
  }

  return result;
}
