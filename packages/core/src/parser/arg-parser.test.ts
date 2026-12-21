import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { arg } from "../core/arg-registry.js";
import { defineCommand } from "../core/command.js";
import { extractFields } from "../core/schema-extractor.js";
import {
  DuplicateAliasError,
  DuplicateNegationError,
  FieldTypeConflictError,
  PositionalConfigError,
} from "../validator/command-validator.js";
import { parseArgs } from "./arg-parser.js";
import { parseArgv } from "./argv-parser.js";

/**
 * Task 4.2: Argument parser tests
 * - Map positional arguments to defined names
 * - Detect --help / -h flags
 * - Extract subcommand names
 * - Detect unknown options
 */
describe("ArgParser", () => {
  describe("parseArgs", () => {
    it("should not support --no-flag by default in direct parseArgv usage", () => {
      const result = parseArgv(["--no-cache"], {
        booleanFlags: new Set(["cache"]),
      });

      expect(result.options.cache).toBeUndefined();
      expect(result.options["no-cache"]).toBe(true);
    });

    describe("missingValues in direct parseArgv usage", () => {
      const table = {
        valueFlags: new Set(["limit", "tag"]),
        booleanFlags: new Set(["yes"]),
        aliasMap: new Map([["l", "limit"]]),
        arrayFlags: new Set(["tag"]),
      };

      it.each([
        [["--limit"], ["limit"]],
        [["--limit", "--yes"], ["limit"]],
        [["-l"], ["limit"]],
        [["-yl"], ["limit"]],
        [
          ["--limit", "--limit", "--tag"],
          ["limit", "tag"],
        ],
      ])("names the value options %j was given no value for", (argv, expected) => {
        const result = parseArgv(argv, table);

        expect(result.missingValues).toEqual(expected);
        for (const name of expected) {
          expect([result.options[name]].flat()).toContain(true);
        }
      });

      it.each([
        [["--limit", "5"]],
        [["--limit=5"]],
        [["--limit="]],
        [["-l5"]],
        [["--limit", "--limit", "5"]],
        [["--yes"]],
        [["--limit", "-5"]],
        [["--tag", "a", "--tag", "b"]],
      ])("names nothing for %j", (argv) => {
        expect(parseArgv(argv, table)).not.toHaveProperty("missingValues");
      });

      it("leaves an option that is not a value option out", () => {
        expect(parseArgv(["--verbose"])).toEqual({
          options: { verbose: true },
          positionals: [],
          rest: [],
        });
      });
    });

    it("should not consume positionals after disabled --no-flag in direct parseArgv usage", () => {
      const result = parseArgv(["--no-cache", "input.txt"], {
        booleanFlags: new Set(["cache"]),
      });

      expect(result.options.cache).toBeUndefined();
      expect(result.options["no-cache"]).toBe(true);
      expect(result.positionals).toEqual(["input.txt"]);
    });

    it("should support --no-flag in direct parseArgv usage when explicitly enabled", () => {
      const result = parseArgv(["--no-cache"], {
        booleanFlags: new Set(["cache"]),
        defaultNegationDisabledFields: new Set(),
      });

      expect(result.options.cache).toBe(false);
      expect(result.options["no-cache"]).toBeUndefined();
    });

    it("should accept a negative number as a long option's value", () => {
      const result = parseArgv(["--count", "-5"], {
        booleanFlags: new Set(),
      });

      expect(result.options.count).toBe("-5");
      expect(result.positionals).toEqual([]);
    });

    it("should accept a negative number as a short option's value", () => {
      const result = parseArgv(["-c", "-5"], {
        booleanFlags: new Set(),
      });

      expect(result.options.c).toBe("-5");
    });

    it("should accept a lone dash as a long option's value", () => {
      const result = parseArgv(["--out", "-"], {
        booleanFlags: new Set(),
      });

      expect(result.options.out).toBe("-");
      expect(result.positionals).toEqual([]);
    });

    it("should accept a lone dash as a short option's value", () => {
      const result = parseArgv(["-o", "-"], {
        booleanFlags: new Set(),
      });

      expect(result.options.o).toBe("-");
    });

    it("should not read a double dash as an option's value", () => {
      const result = parseArgv(["--out", "--", "rest"], {
        booleanFlags: new Set(),
      });

      expect(result.options.out).toBe(true);
      expect(result.rest).toEqual(["rest"]);
    });

    it("should still treat the next token as absent when the option is a boolean flag", () => {
      const result = parseArgv(["--verbose", "-5"], {
        booleanFlags: new Set(["verbose"]),
      });

      expect(result.options.verbose).toBe(true);
      // -5 is combined short flags (-5 -> flag "5"), not a positional or value.
      expect(result.options["5"]).toBe(true);
    });

    describe("combined short options with a value-taking option", () => {
      const clusterOptions = {
        aliasMap: new Map([
          ["a", "all"],
          ["c", "count"],
        ]),
        booleanFlags: new Set(["all"]),
        valueFlags: new Set(["count"]),
      };

      it("should take the rest of the token as the value", () => {
        expect(parseArgv(["-c5"], clusterOptions).options).toEqual({ count: "5" });
        expect(parseArgv(["-ac5"], clusterOptions).options).toEqual({ all: true, count: "5" });
        expect(parseArgv(["-ca"], clusterOptions).options).toEqual({ count: "a" });
      });

      it("should take the next token as the value when the option ends the token", () => {
        const result = parseArgv(["-ac", "5"], clusterOptions);

        expect(result.options).toEqual({ all: true, count: "5" });
        expect(result.positionals).toEqual([]);
      });

      it("should keep an unknown short option in a cluster boolean", () => {
        const result = parseArgv(["-ax", "file.txt"], clusterOptions);

        expect(result.options).toEqual({ all: true, x: true });
        expect(result.positionals).toEqual(["file.txt"]);
      });

      it("should read a value-taking option of a command schema in a cluster", () => {
        const cmd = defineCommand({
          name: "leaf",
          args: z.object({
            all: arg(z.boolean().default(false), { alias: "a" }),
            count: arg(z.string().optional(), { alias: "c" }),
          }),
          run: () => {},
        });

        expect(parseArgs(["-ac5"], cmd).rawArgs).toMatchObject({ all: true, count: "5" });
      });
    });

    it("should not swallow a following flag as a value (long option)", () => {
      const result = parseArgv(["--name", "--verbose"], {
        booleanFlags: new Set(["verbose"]),
      });

      expect(result.options.name).toBe(true);
      expect(result.options.verbose).toBe(true);
    });

    it("should not swallow a following flag as a value (short option)", () => {
      const result = parseArgv(["-n", "--verbose"], {
        booleanFlags: new Set(["verbose"]),
      });

      expect(result.options.n).toBe(true);
      expect(result.options.verbose).toBe(true);
    });

    it("should coerce --flag=true / --flag=false to booleans for boolean flags", () => {
      const trueResult = parseArgv(["--verbose=true"], {
        booleanFlags: new Set(["verbose"]),
      });
      expect(trueResult.options.verbose).toBe(true);

      const falseResult = parseArgv(["--verbose=false"], {
        booleanFlags: new Set(["verbose"]),
      });
      expect(falseResult.options.verbose).toBe(false);
    });

    it("should coerce Go strconv.ParseBool literals for --flag=value on boolean flags", () => {
      const trueLiterals = ["1", "t", "T", "TRUE", "True"];
      const falseLiterals = ["0", "f", "F", "FALSE", "False"];

      for (const literal of trueLiterals) {
        const result = parseArgv([`--verbose=${literal}`], {
          booleanFlags: new Set(["verbose"]),
        });
        expect(result.options.verbose).toBe(true);
      }

      for (const literal of falseLiterals) {
        const result = parseArgv([`--verbose=${literal}`], {
          booleanFlags: new Set(["verbose"]),
        });
        expect(result.options.verbose).toBe(false);
      }
    });

    it("should detect help flag (--help)", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = parseArgs(["--help"], cmd);

      expect(result.helpRequested).toBe(true);
    });

    it("should detect help flag (-h)", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = parseArgs(["-h"], cmd);

      expect(result.helpRequested).toBe(true);
    });

    it("should detect --help-all flag", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = parseArgs(["--help-all"], cmd);

      expect(result.helpAllRequested).toBe(true);
      expect(result.helpRequested).toBe(false);
    });

    it("should detect --help-json flag", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = parseArgs(["--help-json"], cmd);

      expect(result.helpJsonRequested).toBe(true);
      expect(result.helpRequested).toBe(false);
      expect(result.helpAllRequested).toBe(false);
    });

    it("should prioritize --help-json over --help when both are present", () => {
      const cmd = defineCommand({
        name: "test-cmd",
      });

      const result = parseArgs(["--help", "--help-json"], cmd);

      expect(result.helpJsonRequested).toBe(true);
      expect(result.helpRequested).toBe(false);
    });

    it("should detect -H flag as help-all when command has subcommands", () => {
      const subCmd = defineCommand({ name: "build" });
      const cmd = defineCommand({
        name: "cli",
        subCommands: { build: subCmd },
      });

      const result = parseArgs(["-H"], cmd);

      expect(result.helpAllRequested).toBe(true);
      expect(result.helpRequested).toBe(false);
    });

    it("should allow user to use -H alias and override --help-all", () => {
      const cmd = defineCommand({
        name: "cli",
        args: z.object({
          host: arg(z.string(), { alias: "H", overrideBuiltinAlias: true }),
        }),
      });

      const result = parseArgs(["-H", "localhost"], cmd);

      expect(result.helpAllRequested).toBe(false);
      expect(result.rawArgs.host).toBe("localhost");
    });

    it("should throw error when a field's cliName collides with a reserved long name", () => {
      // No `alias` is set, so the type-level check (which only inspects
      // alias/hiddenAlias, not cliName) can't catch this; it's a
      // runtime-only rejection.
      const cmd = defineCommand({
        name: "cli",
        args: z.object({
          helpAll: arg(z.string()),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(
        /Field "helpAll" collides with the built-in --help-all option/,
      );
    });

    it("should throw error for a reserved long-name collision even with overrideBuiltinAlias: true (no escape hatch for long names)", () => {
      const cmd = defineCommand({
        name: "cli",
        args: z.object({
          // @ts-expect-error - BuiltinOverrideArgMeta still requires `alias`
          // to be "h" | "H"; this has no bearing on the (runtime-only)
          // long-name collision check below, which doesn't consult `alias`'s
          // type at all.
          helpAll: arg(z.string(), { overrideBuiltinAlias: true }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(
        /Field "helpAll" collides with the built-in --help-all option/,
      );
    });

    it("should throw error when -h alias is used without override flag", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          // @ts-expect-error - testing error case for missing overrideBuiltinAlias
          header: arg(z.string(), { alias: "h" }),
        }),
      });

      expect(() => parseArgs(["--help"], cmd)).toThrow(
        /Alias "h" is reserved for --help\. To override this, set \{ overrideBuiltinAlias: true \} for "header"/,
      );
    });

    it("should throw error when a field name starts with $", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          $source: arg(z.string().optional()),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(
        /Field "\$source" starts with "\$", which is reserved for framework-injected helpers/,
      );
    });

    it("should reject reserved alias inside an `as const` alias array at the type level", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          // @ts-expect-error - reserved alias inside a narrowed tuple must require overrideBuiltinAlias
          header: arg(z.string(), { alias: ["H", "host"] as const }),
        }),
      });

      // Runtime enforcement regardless of type narrowing
      expect(() => parseArgs([], cmd)).toThrow(/Alias "H" is reserved for --help-all/);
    });

    it("should reject reserved value in hiddenAlias when narrowed as a tuple", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          // @ts-expect-error - reserved alias inside a narrowed hiddenAlias tuple must require overrideBuiltinAlias
          header: arg(z.string(), { hiddenAlias: ["h"] as const }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(/Alias "h" is reserved for --help/);
    });

    it("should still catch reserved alias in a widened array at runtime", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          // TypeScript widens `["H", "host"]` to string[] here, so the type-level
          // guard cannot fire — but the runtime validator still does.
          header: arg(z.string(), { alias: ["H", "host"] }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(/Alias "H" is reserved for --help-all/);
    });

    it("should prioritize subcommand over --help-all", () => {
      const subCmd = defineCommand({ name: "build" });
      const cmd = defineCommand({
        name: "cli",
        subCommands: { build: subCmd },
      });

      const result = parseArgs(["build", "--help-all"], cmd);

      expect(result.subCommand).toBe("build");
      expect(result.remainingArgs).toEqual(["--help-all"]);
    });

    it("should map positional arguments to defined names", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          input: arg(z.string(), { positional: true }),
          output: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["file1.txt", "file2.txt"], cmd);

      expect(result.rawArgs.input).toBe("file1.txt");
      expect(result.rawArgs.output).toBe("file2.txt");
      expect(result.positionals).toEqual(["file1.txt", "file2.txt"]);
    });

    it("should extract subcommand name", () => {
      const subCmd = defineCommand({ name: "build" });
      const cmd = defineCommand({
        name: "cli",
        subCommands: { build: subCmd },
      });

      const result = parseArgs(["build", "--verbose"], cmd);

      expect(result.subCommand).toBe("build");
    });

    it("should extract remaining args after subcommand", () => {
      const subCmd = defineCommand({
        name: "build",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
      });
      const cmd = defineCommand({
        name: "cli",
        subCommands: { build: subCmd },
      });

      const result = parseArgs(["build", "--verbose"], cmd);

      expect(result.subCommand).toBe("build");
      expect(result.remainingArgs).toEqual(["--verbose"]);
    });

    it("should detect unknown flags", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
      });

      const result = parseArgs(["--verbose", "--unknown-flag"], cmd);

      // unknownFlags stores the flag name without the -- prefix
      expect(result.unknownFlags).toContain("unknown-flag");
    });

    it("should parse named options", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          output: arg(z.string(), { alias: "o" }),
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
      });

      const result = parseArgs(["-o", "out.txt", "-v"], cmd);

      expect(result.rawArgs.output).toBe("out.txt");
      expect(result.rawArgs.verbose).toBe(true);
    });

    it("should handle mixed positional and named args", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          file: arg(z.string(), { positional: true }),
          verbose: arg(z.boolean().default(false), { alias: "v" }),
          output: arg(z.string(), { alias: "o" }),
        }),
      });

      const result = parseArgs(["input.txt", "-v", "-o", "output.txt"], cmd);

      expect(result.rawArgs.file).toBe("input.txt");
      expect(result.rawArgs.verbose).toBe(true);
      expect(result.rawArgs.output).toBe("output.txt");
    });

    it("should handle version flag (--version)", () => {
      const cmd = defineCommand({
        name: "test-cmd",
      });

      const result = parseArgs(["--version"], cmd);

      expect(result.versionRequested).toBe(true);
    });

    it("should return empty subCommand when no subcommands defined", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          verbose: z.boolean().default(false),
        }),
      });

      const result = parseArgs(["arg1"], cmd);

      expect(result.subCommand).toBeUndefined();
    });
  });

  describe("Multiple positional arguments", () => {
    it("should map multiple positionals in definition order", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          src: arg(z.string(), { positional: true }),
          dest: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["input.txt", "output.txt"], cmd);

      expect(result.rawArgs.src).toBe("input.txt");
      expect(result.rawArgs.dest).toBe("output.txt");
      expect(result.positionals).toEqual(["input.txt", "output.txt"]);
    });

    it("should handle optional positional at the end", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          input: arg(z.string(), { positional: true }),
          output: arg(z.string().optional(), { positional: true }),
        }),
      });

      // With both positionals
      const result1 = parseArgs(["in.txt", "out.txt"], cmd);
      expect(result1.rawArgs.input).toBe("in.txt");
      expect(result1.rawArgs.output).toBe("out.txt");

      // With only required positional
      const result2 = parseArgs(["in.txt"], cmd);
      expect(result2.rawArgs.input).toBe("in.txt");
      expect(result2.rawArgs.output).toBeUndefined();
    });

    it("should handle three or more positionals", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          action: arg(z.string(), { positional: true }),
          source: arg(z.string(), { positional: true }),
          target: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["copy", "/from/path", "/to/path"], cmd);

      expect(result.rawArgs.action).toBe("copy");
      expect(result.rawArgs.source).toBe("/from/path");
      expect(result.rawArgs.target).toBe("/to/path");
    });

    it("should handle mixed positionals and named options", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          input: arg(z.string(), { positional: true }),
          output: arg(z.string(), { positional: true }),
          verbose: arg(z.boolean().default(false), { alias: "v" }),
          format: arg(z.string().default("json"), { alias: "f" }),
        }),
      });

      const result = parseArgs(["in.txt", "-v", "out.txt", "-f", "yaml"], cmd);

      expect(result.rawArgs.input).toBe("in.txt");
      expect(result.rawArgs.output).toBe("out.txt");
      expect(result.rawArgs.verbose).toBe(true);
      expect(result.rawArgs.format).toBe("yaml");
    });

    it("should handle fewer positionals than defined", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          first: arg(z.string(), { positional: true }),
          second: arg(z.string(), { positional: true }),
          third: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["only-one"], cmd);

      expect(result.rawArgs.first).toBe("only-one");
      expect(result.rawArgs.second).toBeUndefined();
      expect(result.rawArgs.third).toBeUndefined();
    });

    it("should throw error when positional follows array positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          files: arg(z.array(z.string()), { positional: true }),
          output: arg(z.string(), { positional: true }),
        }),
      });

      expect(() => parseArgs(["a.txt", "b.txt", "out.txt"], cmd)).toThrow(PositionalConfigError);
      expect(() => parseArgs(["a.txt", "b.txt", "out.txt"], cmd)).toThrow(
        /output.*cannot follow.*files/,
      );
    });

    it("should throw error when multiple positionals follow array positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          items: arg(z.array(z.string()), { positional: true }),
          target: arg(z.string(), { positional: true }),
          mode: arg(z.string(), { positional: true }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(PositionalConfigError);
      expect(() => parseArgs([], cmd)).toThrow(/target.*cannot follow.*items/);
    });

    it("should allow array positional as the last positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          command: arg(z.string(), { positional: true }),
          files: arg(z.array(z.string()), { positional: true }),
        }),
      });

      // Should not throw
      const result = parseArgs(["build", "a.txt", "b.txt"], cmd);

      expect(result.rawArgs.command).toBe("build");
      expect(result.rawArgs.files).toEqual(["a.txt", "b.txt"]);
    });

    it("should allow single array positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          files: arg(z.array(z.string()), { positional: true }),
        }),
      });

      // Should not throw
      const result = parseArgs(["a.txt", "b.txt", "c.txt"], cmd);

      expect(result.rawArgs.files).toEqual(["a.txt", "b.txt", "c.txt"]);
    });

    it("should throw error when required positional follows optional positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          optional: arg(z.string().optional(), { positional: true }),
          required: arg(z.string(), { positional: true }),
        }),
      });

      expect(() => parseArgs(["value1", "value2"], cmd)).toThrow(PositionalConfigError);
      expect(() => parseArgs(["value1", "value2"], cmd)).toThrow(
        /required.*cannot follow.*optional/,
      );
    });

    it("should throw error when multiple required follow optional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          first: arg(z.string().optional(), { positional: true }),
          second: arg(z.string(), { positional: true }),
          third: arg(z.string(), { positional: true }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(PositionalConfigError);
      expect(() => parseArgs([], cmd)).toThrow(/second.*cannot follow.*first/);
    });

    it("should allow optional positional at the end", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          required1: arg(z.string(), { positional: true }),
          required2: arg(z.string(), { positional: true }),
          optional: arg(z.string().optional(), { positional: true }),
        }),
      });

      // Should not throw
      const result = parseArgs(["a", "b", "c"], cmd);

      expect(result.rawArgs.required1).toBe("a");
      expect(result.rawArgs.required2).toBe("b");
      expect(result.rawArgs.optional).toBe("c");
    });

    it("should allow multiple optional positionals at the end", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          required: arg(z.string(), { positional: true }),
          optional1: arg(z.string().optional(), { positional: true }),
          optional2: arg(z.string().optional(), { positional: true }),
        }),
      });

      // Should not throw
      const result = parseArgs(["a", "b"], cmd);

      expect(result.rawArgs.required).toBe("a");
      expect(result.rawArgs.optional1).toBe("b");
      expect(result.rawArgs.optional2).toBeUndefined();
    });

    it("should allow all optional positionals", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          first: arg(z.string().optional(), { positional: true }),
          second: arg(z.string().optional(), { positional: true }),
        }),
      });

      // Should not throw
      const result = parseArgs(["only-one"], cmd);

      expect(result.rawArgs.first).toBe("only-one");
      expect(result.rawArgs.second).toBeUndefined();
    });

    it("should handle default values as optional positionals", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          input: arg(z.string(), { positional: true }),
          output: arg(z.string().default("out.txt"), { positional: true }),
        }),
      });

      // Should not throw - default values make positional optional
      const result = parseArgs(["in.txt"], cmd);

      expect(result.rawArgs.input).toBe("in.txt");
      expect(result.rawArgs.output).toBeUndefined(); // Will get default via Zod validation
    });

    it("should throw error when array positional follows optional positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          optional: arg(z.string().optional(), { positional: true }),
          files: arg(z.array(z.string()), { positional: true }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(PositionalConfigError);
      expect(() => parseArgs([], cmd)).toThrow(/files.*cannot be used with.*optional/);
    });

    it("should throw error when array positional follows default positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          mode: arg(z.string().default("default"), { positional: true }),
          files: arg(z.array(z.string()), { positional: true }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(PositionalConfigError);
      expect(() => parseArgs([], cmd)).toThrow(/files.*cannot be used with.*mode/);
    });

    it("should reject a union option whose own positionals put another positional after an array", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.union([
          z.object({
            src: arg(z.string(), { positional: true }),
            dest: arg(z.string(), { positional: true }),
          }),
          z.object({
            src: arg(z.array(z.string()), { positional: true }),
            dest: arg(z.string(), { positional: true }),
          }),
        ]),
      });

      expect(() => parseArgs([], cmd)).toThrow(PositionalConfigError);
    });

    it("should allow required positionals before array positional", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          command: arg(z.string(), { positional: true }),
          target: arg(z.string(), { positional: true }),
          files: arg(z.array(z.string()), { positional: true }),
        }),
      });

      // Should not throw - all positionals before array are required
      const result = parseArgs(["build", "app", "a.ts", "b.ts"], cmd);

      expect(result.rawArgs.command).toBe("build");
      expect(result.rawArgs.target).toBe("app");
      expect(result.rawArgs.files).toEqual(["a.ts", "b.ts"]);
    });

    it("should report a positional's name passed as a long option as an unknown flag", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["--name=dev"], cmd);

      expect(result.unknownFlags).toEqual(["name"]);
    });

    it("should report a camelCase positional passed as a kebab-case long option under the typed name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          outputFile: arg(z.string().optional(), { positional: true }),
        }),
      });

      const result = parseArgs(["--output-file=out.txt"], cmd);

      expect(result.unknownFlags).toEqual(["output-file"]);
    });

    it("should fill a positional declared with named from a long option", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: arg(z.string(), { positional: { named: true } }),
        }),
      });

      const result = parseArgs(["--name=-dev"], cmd);

      expect(result.rawArgs.name).toBe("-dev");
      expect(result.unknownFlags).toEqual([]);
    });

    it("should pass the next positional token on when a named positional is given as a long option", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          src: arg(z.string(), { positional: { named: true } }),
          dest: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["--src", "a.txt", "b.txt"], cmd);

      expect(result.rawArgs).toMatchObject({ src: "a.txt", dest: "b.txt" });
    });

    it("should fill a positional without named from its token even when its name is also given as a long option", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: arg(z.string(), { positional: true }),
        }),
      });

      const result = parseArgs(["--name", "x", "dev"], cmd);

      expect(result.rawArgs.name).toBe("dev");
    });

    it("should not fill a positional from a long option with its name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          name: arg(z.string().optional(), { positional: true }),
        }),
      });

      const result = parseArgs(["--name", "dev"], cmd);

      expect(result.rawArgs.name).toBeUndefined();
    });
  });

  describe("Array arguments", () => {
    it("should accumulate multiple values for array flag", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          files: arg(z.array(z.string()), { description: "Input files" }),
        }),
      });

      const result = parseArgs(["--files", "a.txt", "--files", "b.txt", "--files", "c.txt"], cmd);

      expect(result.rawArgs.files).toEqual(["a.txt", "b.txt", "c.txt"]);
    });

    it("should accumulate array values with alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          include: arg(z.array(z.string()), { alias: "I", description: "Include paths" }),
        }),
      });

      const result = parseArgs(["-I", "src", "-I", "lib", "--include", "tests"], cmd);

      expect(result.rawArgs.include).toEqual(["src", "lib", "tests"]);
    });

    it("should handle single value for array flag", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tags: arg(z.array(z.string()).default([]), { alias: "t" }),
        }),
      });

      const result = parseArgs(["--tags", "important"], cmd);

      expect(result.rawArgs.tags).toEqual(["important"]);
    });

    it("should handle array flag with = syntax", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          exclude: arg(z.array(z.string()), { description: "Exclude patterns" }),
        }),
      });

      const result = parseArgs(["--exclude=node_modules", "--exclude=dist"], cmd);

      expect(result.rawArgs.exclude).toEqual(["node_modules", "dist"]);
    });
  });

  describe("Duplicate alias validation", () => {
    it("should throw error when two fields use the same alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
          version: arg(z.string(), { alias: "v" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateAliasError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Duplicate alias "v" detected.*"verbose".*"version"/,
      );
    });

    it("should throw error when alias conflicts with field name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "output" }),
          output: arg(z.string(), { description: "Output file" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateAliasError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Alias "output" for field "verbose" conflicts with existing field name or CLI name "output"/,
      );
    });

    it("should allow different aliases on different fields", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
          output: arg(z.string(), { alias: "o" }),
          force: arg(z.boolean().default(false), { alias: "f" }),
        }),
      });

      // Should not throw
      const result = parseArgs(["-v", "-o", "out.txt", "-f"], cmd);

      expect(result.rawArgs.verbose).toBe(true);
      expect(result.rawArgs.output).toBe("out.txt");
      expect(result.rawArgs.force).toBe(true);
    });

    it("should allow fields without aliases", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          verbose: arg(z.boolean().default(false), { description: "Verbose mode" }),
          output: arg(z.string(), { description: "Output file" }),
        }),
      });

      // Should not throw
      const result = parseArgs(["--verbose", "--output", "out.txt"], cmd);

      expect(result.rawArgs.verbose).toBe(true);
      expect(result.rawArgs.output).toBe("out.txt");
    });
  });

  describe("Duplicate negation validation", () => {
    it("should throw when two fields use the same custom negation name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: "disable-cache" }),
          color: arg(z.boolean().default(true), { negation: "disable-cache" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Duplicate negation "disable-cache".*"cache".*"color"/,
      );
    });

    it("should throw when negation collides with an existing field name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: "output" }),
          output: arg(z.string()),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Negation "output" for field "cache" conflicts with field name "output"/,
      );
    });

    it("should throw when negation collides with another field's alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: "no-buffer" }),
          buffer: arg(z.string(), { alias: "no-buffer" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Negation "no-buffer" for field "cache" conflicts with alias "no-buffer" of field "buffer"/,
      );
    });

    it("should detect camelCase variant collision between two negations", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: "disable-cache" }),
          color: arg(z.boolean().default(true), { negation: "disableCache" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(/Duplicate negation "disableCache"/);
    });

    it("should allow different negation names on different fields", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: "disable-cache" }),
          color: arg(z.boolean().default(true), { negation: "no-color" }),
        }),
      });

      const result = parseArgs(["--disable-cache", "--no-color"], cmd);
      expect(result.rawArgs.cache).toBe(false);
      expect(result.rawArgs.color).toBe(false);
    });

    it("should throw when negation equals its own field name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: "cache" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Negation "cache" for field "cache" conflicts with the same field's own field name "cache"/,
      );
    });

    it("should throw when negation equals its own cliName", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          dryRun: arg(z.boolean().default(true), { negation: "dry-run" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(/conflicts with the same field's own CLI name/);
    });

    it("should throw when negation equals its own alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { alias: "no-buffer", negation: "no-buffer" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(/conflicts with the same field's own alias/);
    });

    it("should allow custom negation that matches another field's disabled-by-default `--no-X`", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          color: arg(z.boolean().default(true)),
          cache: arg(z.boolean().default(true), { negation: "no-color" }),
        }),
      });

      const result = parseArgs(["--no-color"], cmd);
      expect(result.rawArgs.cache).toBe(false);
      expect(result.rawArgs.color).toBeUndefined();
    });

    it("should throw when custom negation shadows another field's opted-in `--no-X`", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          color: arg(z.boolean().default(true), { negation: true }),
          cache: arg(z.boolean().default(true), { negation: "no-color" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Negation "no-color" for field "cache" conflicts with default negation "no-color" of field "color"/,
      );
    });

    it("should throw when custom negation shadows another field's opted-in `--noX` (camelCase)", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          color: arg(z.boolean().default(true), { negation: true }),
          cache: arg(z.boolean().default(true), { negation: "noColor" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(/conflicts with default negation "noColor"/);
    });

    it("should throw when custom negation shadows kebab-case field's opted-in `--noX` (camelCase derived from cliName)", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          "dry-run": arg(z.boolean().default(true), { negation: true }),
          cache: arg(z.boolean().default(true), { negation: "noDryRun" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(/conflicts with default negation "noDryRun"/);
    });

    it("should throw when custom negation shadows another field's implicit camelCase positive flag", () => {
      // `"dry-run"` is accepted by the parser as both `--dry-run` and `--dryRun`,
      // so a custom `negation: "dryRun"` on another field would silently steal
      // the positive form. Validator must reject this.
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          "dry-run": arg(z.boolean().default(true)),
          cache: arg(z.boolean().default(true), { negation: "dryRun" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateNegationError);
      expect(() => parseArgs([], cmd)).toThrow(
        /conflicts with field name "dryRun" of field "dry-run"/,
      );
    });

    it("should allow custom negation that shadows a field with explicit `negation: false`", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          color: arg(z.boolean().default(true), { negation: false }),
          cache: arg(z.boolean().default(true), { negation: "no-color" }),
        }),
      });

      // Should not throw — `color` has opted out of default negation entirely
      const result = parseArgs(["--no-color"], cmd);
      expect(result.rawArgs.cache).toBe(false);
    });

    it("should allow `negation: true` on multiple fields (uses default --no-X prefix)", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          cache: arg(z.boolean().default(true), { negation: true }),
          color: arg(z.boolean().default(true), { negation: true }),
        }),
      });

      const result = parseArgs(["--no-cache", "--no-color"], cmd);
      expect(result.rawArgs.cache).toBe(false);
      expect(result.rawArgs.color).toBe(false);
    });
  });

  describe("Long aliases", () => {
    it("should accept a long alias string for a canonical option", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { alias: "to-be" }),
        }),
      });

      const result = parseArgs(["--to-be", "value"], cmd);
      expect(result.rawArgs.tobe).toBe("value");
      expect(result.unknownFlags).toEqual([]);
    });

    it("should also accept the camelCase variant of a kebab-case long alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { alias: "to-be" }),
        }),
      });

      const result = parseArgs(["--toBe", "value"], cmd);
      expect(result.rawArgs.tobe).toBe("value");
    });

    it("should support mixing a short alias and a long alias in an array", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { alias: ["t", "to-be"] }),
        }),
      });

      const shortResult = parseArgs(["-t", "value"], cmd);
      expect(shortResult.rawArgs.tobe).toBe("value");

      const longAliasResult = parseArgs(["--to-be", "other"], cmd);
      expect(longAliasResult.rawArgs.tobe).toBe("other");

      const canonicalResult = parseArgs(["--tobe", "third"], cmd);
      expect(canonicalResult.rawArgs.tobe).toBe("third");
    });

    it("should detect duplicate aliases inside an array", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          first: arg(z.string(), { alias: ["a", "long-name"] }),
          second: arg(z.string(), { alias: "long-name" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateAliasError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Duplicate alias "long-name" detected.*"first".*"second"/,
      );
    });

    it("should detect a long alias colliding with an existing option name", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { alias: "output" }),
          output: arg(z.string()),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateAliasError);
      expect(() => parseArgs([], cmd)).toThrow(
        /Alias "output" for field "tobe" conflicts with existing field name or CLI name "output"/,
      );
    });

    it("should detect camelCase variant collision between long alias and explicit alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          first: arg(z.string(), { alias: "to-be" }),
          second: arg(z.string(), { alias: "toBe" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateAliasError);
      expect(() => parseArgs([], cmd)).toThrow(/Duplicate alias "toBe".*"first".*"second"/);
    });
  });

  describe("hiddenAlias", () => {
    it("should accept a hidden alias at parse time", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { hiddenAlias: "legacy" }),
        }),
      });

      const result = parseArgs(["--legacy", "value"], cmd);
      expect(result.rawArgs.tobe).toBe("value");
      expect(result.unknownFlags).toEqual([]);
    });

    it("should accept both visible alias and hidden alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { alias: "to-be", hiddenAlias: ["legacy", "l"] }),
        }),
      });

      expect(parseArgs(["--to-be", "a"], cmd).rawArgs.tobe).toBe("a");
      expect(parseArgs(["--legacy", "b"], cmd).rawArgs.tobe).toBe("b");
      expect(parseArgs(["-l", "c"], cmd).rawArgs.tobe).toBe("c");
    });

    it("should detect duplicates between visible alias and hidden alias across fields", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          a: arg(z.string(), { alias: "shared" }),
          b: arg(z.string(), { hiddenAlias: "shared" }),
        }),
      });

      expect(() => parseArgs([], cmd)).toThrow(DuplicateAliasError);
    });

    it("should drop hiddenAlias entries that duplicate the visible alias", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          tobe: arg(z.string(), { alias: "to-be", hiddenAlias: "to-be" }),
        }),
      });

      // visible wins; parser should still work
      const result = parseArgs(["--to-be", "value"], cmd);
      expect(result.rawArgs.tobe).toBe("value");
    });
  });

  describe("Kebab-case to camelCase conversion", () => {
    it("should convert --dry-run to dryRun", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          dryRun: arg(z.boolean().default(false), { description: "Dry run mode" }),
        }),
      });

      const result = parseArgs(["--dry-run"], cmd);

      expect(result.rawArgs.dryRun).toBe(true);
    });

    it("should convert --output-dir to outputDir", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          outputDir: arg(z.string(), { description: "Output directory" }),
        }),
      });

      const result = parseArgs(["--output-dir", "./dist"], cmd);

      expect(result.rawArgs.outputDir).toBe("./dist");
    });

    it("should convert multiple kebab-case options", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          dryRun: arg(z.boolean().default(false)),
          outputDir: arg(z.string().default("./out")),
          skipTests: arg(z.boolean().default(false)),
        }),
      });

      const result = parseArgs(["--dry-run", "--output-dir", "./build", "--skip-tests"], cmd);

      expect(result.rawArgs.dryRun).toBe(true);
      expect(result.rawArgs.outputDir).toBe("./build");
      expect(result.rawArgs.skipTests).toBe(true);
    });

    it("should work with alias and kebab-case together", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          dryRun: arg(z.boolean().default(false), { alias: "d" }),
          outputDir: arg(z.string().default("./out"), { alias: "o" }),
        }),
      });

      // Use alias for dryRun, kebab-case for outputDir
      const result = parseArgs(["-d", "--output-dir", "./build"], cmd);

      expect(result.rawArgs.dryRun).toBe(true);
      expect(result.rawArgs.outputDir).toBe("./build");
    });

    it("should support --no-kebab-case for opt-in boolean negation", () => {
      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          dryRun: arg(z.boolean().default(true), { negation: true }),
        }),
      });

      const result = parseArgs(["--no-dry-run"], cmd);

      expect(result.rawArgs.dryRun).toBe(false);
    });
  });

  describe("Environment variable fallback", () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it("should select a discriminated-union variant from a discriminator given by environment variable", () => {
      process.env.RELEASE_ACTION = "rollback";
      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({
            action: arg(z.literal("deploy"), { env: "RELEASE_ACTION" }),
            target: arg(z.string(), { positional: true }),
          }),
          z.object({
            action: arg(z.literal("rollback"), { env: "RELEASE_ACTION" }),
            target: arg(z.string()),
          }),
        ]),
      });

      const result = parseArgs(["--target", "v1"], cmd);

      expect(result.rawArgs).toMatchObject({ action: "rollback", target: "v1" });
    });

    it("should use environment variable when CLI arg not provided", () => {
      process.env.MY_PORT = "8080";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          port: arg(z.string(), { env: "MY_PORT" }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.port).toBe("8080");
    });

    it("should prioritize CLI arg over environment variable", () => {
      process.env.MY_PORT = "8080";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          port: arg(z.string(), { env: "MY_PORT" }),
        }),
      });

      const result = parseArgs(["--port", "3000"], cmd);

      expect(result.rawArgs.port).toBe("3000");
    });

    it("should use first defined env var from array", () => {
      process.env.PORT = "8080";
      process.env.SERVER_PORT = "9090";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          port: arg(z.string(), { env: ["PORT", "SERVER_PORT"] }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.port).toBe("8080");
    });

    it("should fallback to second env var if first is not set", () => {
      delete process.env.PORT;
      process.env.SERVER_PORT = "9090";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          port: arg(z.string(), { env: ["PORT", "SERVER_PORT"] }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.port).toBe("9090");
    });

    it("should not set value if no env vars are defined", () => {
      delete process.env.PORT;
      delete process.env.SERVER_PORT;

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          port: arg(z.string().optional(), { env: ["PORT", "SERVER_PORT"] }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.port).toBeUndefined();
    });

    it("should coerce boolean env var values using Go's strconv.ParseBool literals", () => {
      process.env.RUNNER_DEBUG = "1";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          debug: arg(z.boolean(), { env: "RUNNER_DEBUG" }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.debug).toBe(true);
    });

    it("should coerce every Go strconv.ParseBool literal for boolean env vars", () => {
      const trueLiterals = ["1", "t", "T", "TRUE", "true", "True"];
      const falseLiterals = ["0", "f", "F", "FALSE", "false", "False"];

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          debug: arg(z.boolean(), { env: "DEBUG_FLAG" }),
        }),
      });

      for (const literal of trueLiterals) {
        process.env.DEBUG_FLAG = literal;
        expect(parseArgs([], cmd).rawArgs.debug).toBe(true);
      }

      for (const literal of falseLiterals) {
        process.env.DEBUG_FLAG = literal;
        expect(parseArgs([], cmd).rawArgs.debug).toBe(false);
      }
    });

    it("should leave unrecognized boolean env var values unchanged for downstream validation", () => {
      process.env.DEBUG_FLAG = "yes";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          debug: arg(z.boolean(), { env: "DEBUG_FLAG" }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.debug).toBe("yes");
    });

    it("should not coerce env var values for non-boolean fields", () => {
      process.env.MY_PORT = "1";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          port: arg(z.string(), { env: "MY_PORT" }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.port).toBe("1");
    });

    it("should work with kebab-case options and env vars", () => {
      process.env.OUTPUT_DIR = "/tmp/build";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          outputDir: arg(z.string(), { env: "OUTPUT_DIR" }),
        }),
      });

      const result = parseArgs([], cmd);

      expect(result.rawArgs.outputDir).toBe("/tmp/build");
    });

    it("should allow CLI kebab-case to override env var", () => {
      process.env.OUTPUT_DIR = "/tmp/build";

      const cmd = defineCommand({
        name: "test-cmd",
        args: z.object({
          outputDir: arg(z.string(), { env: "OUTPUT_DIR" }),
        }),
      });

      const result = parseArgs(["--output-dir", "./local"], cmd);

      expect(result.rawArgs.outputDir).toBe("./local");
    });
  });

  describe("global args", () => {
    const globalSchema = z.object({
      verbose: arg(z.boolean().default(false), { alias: "v", description: "Verbose" }),
      config: arg(z.string().optional(), { description: "Config file" }),
    });
    const globalExtracted = extractFields(globalSchema);

    it("separates global flags from local args after subcommand", () => {
      const cmd = defineCommand({
        name: "root",
        subCommands: {
          build: defineCommand({
            name: "build",
            args: z.object({
              output: arg(z.string().default("dist"), { description: "Output dir" }),
            }),
          }),
        },
      });

      const result = parseArgs(["build", "--verbose", "--output", "out"], cmd, {
        globalExtracted,
      });

      expect(result.subCommand).toBe("build");
      expect(result.remainingArgs).toEqual(["--verbose", "--output", "out"]);
    });

    it("parses global flags before subcommand", () => {
      const cmd = defineCommand({
        name: "root",
        subCommands: {
          build: defineCommand({ name: "build" }),
        },
      });

      const result = parseArgs(["--verbose", "--config", "app.json", "build"], cmd, {
        globalExtracted,
      });

      expect(result.subCommand).toBe("build");
      expect(result.rawGlobalArgs).toEqual({ verbose: true, config: "app.json" });
    });

    it("separates global from local on leaf command (no subcommands)", () => {
      const cmd = defineCommand({
        name: "leaf",
        args: z.object({
          output: arg(z.string().default("dist"), { description: "Output" }),
        }),
        run: () => {},
      });

      const result = parseArgs(["--verbose", "--output", "out"], cmd, {
        globalExtracted,
      });

      expect(result.rawArgs.output).toBe("out");
      expect(result.rawGlobalArgs).toEqual({ verbose: true });
    });

    it("keeps an option alias that only a later union variant declares local when a global shares it", () => {
      const globalWithT = extractFields(
        z.object({ tag: arg(z.string().optional(), { alias: "t" }) }),
      );
      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({ action: z.literal("deploy"), target: arg(z.string(), { positional: true }) }),
          z.object({ action: z.literal("rollback"), target: arg(z.string(), { alias: "t" }) }),
        ]),
        run: () => {},
      });

      const result = parseArgs(["--action", "rollback", "-t", "v1"], cmd, {
        globalExtracted: globalWithT,
      });

      expect(result.rawArgs.target).toBe("v1");
      expect(result.rawGlobalArgs?.tag).toBeUndefined();
    });

    it("keeps a later variant's own alias local when an earlier variant gives the option another alias", () => {
      const globalWithT = extractFields(
        z.object({ tag: arg(z.string().optional(), { alias: "t" }) }),
      );
      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({ action: z.literal("deploy"), target: arg(z.string(), { alias: "x" }) }),
          z.object({ action: z.literal("rollback"), target: arg(z.string(), { alias: "t" }) }),
        ]),
        run: () => {},
      });

      const result = parseArgs(["--action", "rollback", "-t", "v1"], cmd, {
        globalExtracted: globalWithT,
      });

      expect(result.rawArgs.target).toBe("v1");
      expect(result.rawGlobalArgs?.tag).toBeUndefined();
    });

    it("rejects a local field that has the same name as a global field", () => {
      const cmd = defineCommand({
        name: "leaf",
        args: z.object({ output: arg(z.string().default("local-default")) }),
        run: () => {},
      });

      expect(() =>
        parseArgs(["--output", "mine"], cmd, {
          globalExtracted: extractFields(
            z.object({ output: arg(z.string().default("global-default")) }),
          ),
        }),
      ).toThrow(FieldTypeConflictError);
    });

    describe("combined short global options", () => {
      const clusterExtracted = extractFields(
        z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
          name: arg(z.string().optional(), { alias: "n" }),
        }),
      );
      const leaf = defineCommand({
        name: "leaf",
        args: z.object({ output: arg(z.string().default("dist")) }),
        run: () => {},
      });

      it("parses them before a subcommand", () => {
        const cmd = defineCommand({ name: "root", subCommands: { build: leaf } });

        const result = parseArgs(["-vn5", "build"], cmd, { globalExtracted: clusterExtracted });

        expect(result.subCommand).toBe("build");
        expect(result.rawGlobalArgs).toEqual({ verbose: true, name: "5" });
      });

      it("separates them from local args", () => {
        const attached = parseArgs(["--output", "out", "-vn5"], leaf, {
          globalExtracted: clusterExtracted,
        });
        const separate = parseArgs(["-vn", "5", "--output", "out"], leaf, {
          globalExtracted: clusterExtracted,
        });

        for (const result of [attached, separate]) {
          expect(result.rawArgs.output).toBe("out");
          expect(result.rawGlobalArgs).toEqual({ verbose: true, name: "5" });
          expect(result.unknownFlags).toEqual([]);
        }
      });

      it("reads a negative number as the value of a global option, combined or not", () => {
        const cmd = defineCommand({ name: "root", subCommands: { build: leaf } });

        const beforeSub = parseArgs(["-vn", "-5", "build"], cmd, {
          globalExtracted: clusterExtracted,
        });

        expect(beforeSub.subCommand).toBe("build");
        expect(beforeSub.rawGlobalArgs).toEqual({ verbose: true, name: "-5" });
        for (const argv of [
          ["-vn", "-5", "--output", "out"],
          ["-n", "-5", "--output", "out"],
          ["--output", "out", "--name", "-5"],
        ]) {
          const result = parseArgs(argv, leaf, { globalExtracted: clusterExtracted });

          expect(result.rawArgs.output).toBe("out");
          expect(result.rawGlobalArgs).toMatchObject({ name: "-5" });
          expect(result.unknownFlags).toEqual([]);
        }
      });

      it("leaves them to the command when a local option shares an alias", () => {
        const local = defineCommand({
          name: "leaf",
          args: z.object({ count: arg(z.string().optional(), { alias: "n" }) }),
          run: () => {},
        });

        const result = parseArgs(["-vn5"], local, { globalExtracted: clusterExtracted });

        expect(result.rawArgs.count).toBe("5");
        expect(result.rawGlobalArgs?.name).toBeUndefined();
      });
    });

    it("returns empty rawGlobalArgs when no global flags provided", () => {
      const cmd = defineCommand({
        name: "leaf",
        args: z.object({
          output: arg(z.string().default("dist"), { description: "Output" }),
        }),
        run: () => {},
      });

      const result = parseArgs(["--output", "out"], cmd, { globalExtracted });

      expect(result.rawGlobalArgs).toEqual({});
    });
  });

  describe("Bidirectional camelCase/kebab-case support", () => {
    describe("kebab-case field accepts camelCase CLI input", () => {
      it("should accept --dryRun for kebab-case field 'dry-run'", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "dry-run": arg(z.boolean().default(false)),
          }),
        });

        const result = parseArgs(["--dryRun"], cmd);

        expect(result.rawArgs["dry-run"]).toBe(true);
        expect(result.unknownFlags).toEqual([]);
      });

      it("should accept --outputDir for kebab-case field 'output-dir'", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "output-dir": arg(z.string()),
          }),
        });

        const result = parseArgs(["--outputDir", "./dist"], cmd);

        expect(result.rawArgs["output-dir"]).toBe("./dist");
        expect(result.unknownFlags).toEqual([]);
      });

      it("should accept --outputDir=./dist with = syntax", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "output-dir": arg(z.string()),
          }),
        });

        const result = parseArgs(["--outputDir=./dist"], cmd);

        expect(result.rawArgs["output-dir"]).toBe("./dist");
      });

      it("should accept camelCase for array fields", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "include-paths": arg(z.array(z.string())),
          }),
        });

        const result = parseArgs(["--includePaths", "src", "--includePaths", "lib"], cmd);

        expect(result.rawArgs["include-paths"]).toEqual(["src", "lib"]);
        expect(result.unknownFlags).toEqual([]);
      });
    });

    describe("camelCase field accepts both camelCase and kebab-case CLI input", () => {
      it("should accept --dryRun for camelCase field", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            dryRun: arg(z.boolean().default(false)),
          }),
        });

        const result = parseArgs(["--dryRun"], cmd);

        expect(result.rawArgs.dryRun).toBe(true);
        expect(result.unknownFlags).toEqual([]);
      });

      it("should accept --dry-run for camelCase field (existing behavior)", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            dryRun: arg(z.boolean().default(false)),
          }),
        });

        const result = parseArgs(["--dry-run"], cmd);

        expect(result.rawArgs.dryRun).toBe(true);
        expect(result.unknownFlags).toEqual([]);
      });
    });

    describe("boolean negation", () => {
      it("should not support --no-dry-run by default", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "dry-run": arg(z.boolean().default(true)),
          }),
        });

        const result = parseArgs(["--no-dry-run"], cmd);

        expect(result.rawArgs["dry-run"]).toBeUndefined();
        expect(result.unknownFlags).toContain("no-dry-run");
      });

      it("should support --no-dry-run for kebab-case negation when opted in", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "dry-run": arg(z.boolean().default(true), { negation: true }),
          }),
        });

        const result = parseArgs(["--no-dry-run"], cmd);

        expect(result.rawArgs["dry-run"]).toBe(false);
      });

      it("should support --noDryRun for camelCase negation when opted in", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            dryRun: arg(z.boolean().default(true), { negation: true }),
          }),
        });

        const result = parseArgs(["--noDryRun"], cmd);

        expect(result.rawArgs.dryRun).toBe(false);
      });

      it("should support --noDryRun for kebab-case field 'dry-run' when opted in", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "dry-run": arg(z.boolean().default(true), { negation: true }),
          }),
        });

        const result = parseArgs(["--noDryRun"], cmd);

        expect(result.rawArgs["dry-run"]).toBe(false);
      });

      it("should NOT treat --no-dryRun as negation (mixed form blocked)", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            dryRun: arg(z.boolean().default(true)),
          }),
        });

        const result = parseArgs(["--no-dryRun"], cmd);

        // Should NOT set dryRun to false; instead treated as unknown flag
        expect(result.rawArgs.dryRun).toBeUndefined();
      });

      it("should treat --noDryRun as field value when noDryRun is a defined field", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            noDryRun: arg(z.boolean().default(false)),
            dryRun: arg(z.boolean().default(false)),
          }),
        });

        const result = parseArgs(["--noDryRun"], cmd);

        // Should set noDryRun=true (as a flag), not dryRun=false (as negation)
        expect(result.rawArgs.noDryRun).toBe(true);
        expect(result.rawArgs.dryRun).toBeUndefined();
      });

      it("should treat --noDryRun as field value when noDryRun is a string field (not just boolean/array)", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            noDryRun: arg(z.string(), { description: "Some string option" }),
            dryRun: arg(z.boolean().default(false)),
          }),
        });

        const result = parseArgs(["--noDryRun", "someValue"], cmd);

        // noDryRun is a defined string field, so --noDryRun should NOT negate dryRun
        expect(result.rawArgs.noDryRun).toBe("someValue");
        expect(result.rawArgs.dryRun).toBeUndefined();
      });

      it("should treat --no-dry-run as field value when no-dry-run is a defined string field", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "no-dry-run": arg(z.string(), {
              description: "Some string option",
            }),
            "dry-run": arg(z.boolean().default(false)),
          }),
        });

        const result = parseArgs(["--no-dry-run", "someValue"], cmd);

        // no-dry-run is a defined string field, so --no-dry-run should NOT negate dry-run
        expect(result.rawArgs["no-dry-run"]).toBe("someValue");
        expect(result.rawArgs["dry-run"]).toBeUndefined();
      });

      it("should still negate --no-dry-run when no-dry-run is NOT a defined field and negation is opted in", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "dry-run": arg(z.boolean().default(true), { negation: true }),
          }),
        });

        const result = parseArgs(["--no-dry-run"], cmd);

        expect(result.rawArgs["dry-run"]).toBe(false);
      });
    });

    describe("alias collision avoidance", () => {
      it("should reject case-variant collision between kebab and camelCase fields", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "log-level": arg(z.string().optional()),
            logLevel: arg(z.number().optional()),
          }),
        });

        // Case-variant collision is now detected and throws
        expect(() => parseArgs(["--logLevel", "5"], cmd)).toThrow(/case variants of each other/);
      });

      it("should still work when validation is skipped", () => {
        const cmd = defineCommand({
          name: "test-cmd",
          args: z.object({
            "log-level": arg(z.string().optional()),
            logLevel: arg(z.number().optional()),
          }),
        });

        // With skipValidation, the collision check is bypassed
        const result = parseArgs(["--logLevel", "5"], cmd, { skipValidation: true });
        expect(result.rawArgs.logLevel).toBe("5");
      });
    });
  });

  describe("Discriminated union variants that define an argument differently", () => {
    const releaseCommand = (variants: [z.ZodObject<z.ZodRawShape>, z.ZodObject<z.ZodRawShape>]) =>
      defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", variants),
      });
    const deployWithPositionalTarget = z.object({
      action: z.literal("deploy"),
      target: arg(z.string(), { positional: true }),
    });
    const rollbackWithOptionTarget = z.object({
      action: z.literal("rollback"),
      target: arg(z.string()),
    });

    it("should accept a long option that only the selected later variant defines", () => {
      const cmd = releaseCommand([deployWithPositionalTarget, rollbackWithOptionTarget]);

      const result = parseArgs(["--action", "rollback", "--target", "v1"], cmd);

      expect(result.rawArgs.target).toBe("v1");
      expect(result.unknownFlags).toEqual([]);
    });

    it("should reject a long option for an argument the selected variant defines as positional only", () => {
      const cmd = releaseCommand([deployWithPositionalTarget, rollbackWithOptionTarget]);

      const result = parseArgs(["--action", "deploy", "--target", "prod"], cmd);

      expect(result.unknownFlags).toEqual(["target"]);
      expect(result.rawArgs.target).toBeUndefined();
    });

    it("should not fill an argument from a positional token when the selected variant defines it as an option", () => {
      const cmd = releaseCommand([deployWithPositionalTarget, rollbackWithOptionTarget]);

      const result = parseArgs(["--action", "rollback", "v1"], cmd);

      expect(result.rawArgs.target).toBeUndefined();
      expect(result.positionalSlotFields).toEqual([]);
    });

    it("should accept a long option for a positional that only the selected later variant marks named", () => {
      const rollbackWithNamedTarget = z.object({
        action: z.literal("rollback"),
        target: arg(z.string(), { positional: { named: true } }),
      });
      const cmd = releaseCommand([deployWithPositionalTarget, rollbackWithNamedTarget]);

      const result = parseArgs(["--action", "rollback", "--target=-v1"], cmd);

      expect(result.rawArgs.target).toBe("-v1");
    });

    it("should not let an earlier variant's named positional accept a long option in another variant", () => {
      const rollbackWithNamedTarget = z.object({
        action: z.literal("rollback"),
        target: arg(z.string(), { positional: { named: true } }),
      });
      const cmd = releaseCommand([rollbackWithNamedTarget, deployWithPositionalTarget]);

      const result = parseArgs(["--action", "deploy", "--target=prod"], cmd);

      expect(result.unknownFlags).toEqual(["target"]);
    });

    it("should select a variant whose discriminator has a different role than in the first variant", () => {
      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({
            action: z.literal("deploy"),
            target: arg(z.string(), { positional: true }),
          }),
          z.object({
            action: arg(z.literal("rollback"), { positional: true }),
            target: arg(z.string()),
          }),
        ]),
      });

      const result = parseArgs(["rollback", "--target", "v1"], cmd);

      expect(result.rawArgs).toMatchObject({ action: "rollback", target: "v1" });
    });

    it("should select the variant from a discriminator given as a positional", () => {
      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({
            action: arg(z.literal("deploy"), { positional: true }),
            target: arg(z.string(), { positional: true }),
          }),
          z.object({
            action: arg(z.literal("rollback"), { positional: true }),
            target: arg(z.string()),
          }),
        ]),
      });

      const result = parseArgs(["rollback", "--target", "v1"], cmd);

      expect(result.rawArgs).toMatchObject({ action: "rollback", target: "v1" });
    });
  });

  describe("Union options that define an argument differently", () => {
    const syncCommand = defineCommand({
      name: "sync",
      args: z.union([
        z.object({
          source: arg(z.string(), { positional: true }),
          force: arg(z.boolean()),
        }),
        z.object({
          source: arg(z.string()),
          dryRun: arg(z.boolean()),
        }),
      ]),
    });

    it("should read argv with the first option whose definitions fit the tokens", () => {
      const result = parseArgs(["--source", "s3://bucket", "--dry-run"], syncCommand);

      expect(result.rawArgs).toMatchObject({ source: "s3://bucket", dryRun: true });
      expect(result.unknownFlags).toEqual([]);
    });

    it("should keep reading a positional with the first option when its definitions fit", () => {
      const result = parseArgs(["s3://bucket", "--force"], syncCommand);

      expect(result.rawArgs).toMatchObject({ source: "s3://bucket", force: true });
      expect(result.unknownFlags).toEqual([]);
    });
  });
});
