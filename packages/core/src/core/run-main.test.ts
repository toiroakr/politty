import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  spyOnConsoleError,
  spyOnConsoleLog,
  spyOnConsoleWarn,
} from "../../../../tests/utils/console.js";
import { lazy } from "../lazy.js";
import type { AnyCommand } from "../types.js";
import { arg } from "./arg-registry.js";
import { defineCommand } from "./command.js";
import { runCommand, runMain } from "./runner.js";

const useArgv = (argv: string[]) => {
  const originalArgv = process.argv;
  process.argv = argv;
  return {
    [Symbol.dispose]() {
      process.argv = originalArgv;
    },
  };
};

/**
 * Task 8.1: runCommand function tests
 * - Integrate parse → validation → execution flow
 * - Configure default help display behavior
 * - Debug mode options
 */
describe("runCommand", () => {
  describe("Full execution flow", () => {
    it("should parse, validate, and run command", async () => {
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          name: z.string(),
        }),
        run: runFn,
      });

      await runCommand(cmd, ["--name", "John"]);

      expect(runFn).toHaveBeenCalledWith({ name: "John" });
    });

    it("should handle positional arguments", async () => {
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          file: arg(z.string(), { positional: true }),
        }),
        run: runFn,
      });

      await runCommand(cmd, ["input.txt"]);

      expect(runFn).toHaveBeenCalledWith({ file: "input.txt" });
    });

    it("should apply default values", async () => {
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
        run: runFn,
      });

      await runCommand(cmd, []);

      expect(runFn).toHaveBeenCalledWith({ verbose: false });
    });

    it("should return result from run function", async () => {
      const cmd = defineCommand({
        name: "test",
        run: () => ({ success: true }),
      });

      const result = await runCommand(cmd, []);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.result).toEqual({ success: true });
      }
    });
  });

  describe("$source", () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it("reports 'cli' for a flag value provided on the CLI", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ name: arg(z.string(), { env: "MY_NAME" }) }),
        run: runFn,
      });

      await runCommand(cmd, ["--name", "Alice"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("name")).toBe("cli");
    });

    it("reports 'env' for a value resolved via env fallback", async () => {
      process.env.MY_NAME = "Bob";
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ name: arg(z.string(), { env: "MY_NAME" }) }),
        run: runFn,
      });

      await runCommand(cmd, []);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("name")).toBe("env");
    });

    it("reports 'cli' for a positional value even when it equals the env var", async () => {
      // Regression: a naive argv-scan-based classifier would misreport this
      // as "env" since it can't distinguish "typed the same value" from
      // "fell back to the env var" by comparing values alone.
      process.env.MY_NAME = "same-value";
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ name: arg(z.string(), { positional: true, env: "MY_NAME" }) }),
        run: runFn,
      });

      await runCommand(cmd, ["same-value"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("name")).toBe("cli");
    });

    it("reports 'default' for a value resolved via schema default", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ verbose: arg(z.boolean().default(false)) }),
        run: runFn,
      });

      await runCommand(cmd, []);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("verbose")).toBe("default");
    });

    it("resolves both camelCase and kebab-case lookups to the same source", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ apiKey: arg(z.string()) }),
        run: runFn,
      });

      await runCommand(cmd, ["--api-key", "secret"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("apiKey")).toBe("cli");
      expect(args.$source?.("api-key")).toBe("cli");
    });

    it("reports 'env' for a global-only field resolved via env fallback", async () => {
      process.env.FOO_ENV = "from-global-env";
      const runFn = vi.fn();
      const globalArgs = z.object({ foo: arg(z.string().optional(), { env: "FOO_ENV" }) });
      const cmd = defineCommand({ name: "test", run: runFn });

      await runCommand(cmd, [], { globalArgs });

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("foo")).toBe("env");
    });

    it("coerces a boolean global field resolved via env fallback using Go's strconv.ParseBool literals", async () => {
      process.env.RUNNER_DEBUG = "1";
      const runFn = vi.fn();
      const globalArgs = z.object({
        debug: arg(z.boolean().default(false), { env: "RUNNER_DEBUG" }),
      });
      const cmd = defineCommand({ name: "test", run: runFn });

      await runCommand(cmd, [], { globalArgs });

      const args = runFn.mock.calls[0]?.[0];
      expect(args.debug).toBe(true);
      expect(args.$source?.("debug")).toBe("env");
    });

    it("does not let a prompt resolver's explicit undefined clobber an existing CLI-provided global value", async () => {
      const runFn = vi.fn();
      const globalArgs = z.object({ foo: arg(z.string().optional()) });
      const cmd = defineCommand({ name: "test", run: runFn });
      const prompt = vi.fn().mockResolvedValue({ foo: undefined });

      await runCommand(cmd, ["--foo", "mine"], { globalArgs, prompt });

      const args = runFn.mock.calls[0]?.[0];
      expect(args.foo).toBe("mine");
    });
  });

  describe("$invocation", () => {
    it("reports the command's own name with no aliasFor when run directly (no subcommand routing)", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ name: arg(z.string()) }),
        run: runFn,
      });

      await runCommand(cmd, ["--name", "Alice"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$invocation).toEqual({ name: "test" });
    });

    it("reports the command's own name with no aliasFor when a command without an args schema runs directly", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({ name: "test", run: runFn });

      await runCommand(cmd, []);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$invocation).toEqual({ name: "test" });
    });

    it("reports the canonical name with no aliasFor when a subcommand is invoked by its own name", async () => {
      const runFn = vi.fn();
      const sub = defineCommand({ name: "install", aliases: ["i"], run: runFn });
      const root = defineCommand({ name: "cli", subCommands: { install: sub } });

      await runCommand(root, ["install"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$invocation).toEqual({ name: "install" });
    });

    it("reports the alias typed on the CLI plus the canonical name when a subcommand is invoked via alias", async () => {
      const runFn = vi.fn();
      const sub = defineCommand({ name: "install", aliases: ["i"], run: runFn });
      const root = defineCommand({ name: "cli", subCommands: { install: sub } });

      await runCommand(root, ["i"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$invocation).toEqual({ name: "i", aliasFor: "install" });
    });

    it("reports no aliasFor when a subcommand with aliases is run directly (no routing involved)", async () => {
      const runFn = vi.fn();
      const sub = defineCommand({ name: "install", aliases: ["i"], run: runFn });

      await runCommand(sub, []);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$invocation).toEqual({ name: "install" });
    });

    it("only reports the leaf's own alias, not an ancestor's, when both levels are invoked via alias", async () => {
      const runFn = vi.fn();
      const add = defineCommand({ name: "add", aliases: ["a"], run: runFn });
      const remote = defineCommand({ name: "remote", aliases: ["r"], subCommands: { add } });
      const root = defineCommand({ name: "cli", subCommands: { remote } });

      await runCommand(root, ["r", "a"]);

      const args = runFn.mock.calls[0]?.[0];
      expect(args.$invocation).toEqual({ name: "a", aliasFor: "add" });
    });
  });

  describe("same-named field on globalArgs and the local schema", () => {
    it.each([
      ["a subcommand", ["--output", "mine", "sub"]],
      ["a flat command", ["--output", "mine"]],
    ])("rejects an identical definition before running %s", async (kind, argv) => {
      const runFn = vi.fn();
      const output = arg(z.string().default("default"));
      const local = defineCommand({
        name: kind === "a flat command" ? "cli" : "sub",
        args: z.object({ output }),
        run: runFn,
      });
      const cmd =
        kind === "a flat command"
          ? local
          : defineCommand({ name: "cli", subCommands: { sub: local } });

      const result = await runCommand(cmd, argv, { globalArgs: z.object({ output }) });

      expect(result.exitCode).toBe(1);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.message).toContain("can only be declared in one schema");
      }
      expect(runFn).not.toHaveBeenCalled();
    });
  });

  describe("$source for prompt answers", () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it("classifies a local-only answer set in place by a prompt resolver as prompt", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ name: arg(z.string()), mode: arg(z.string()) }),
        run: runFn,
      });
      const result = await runCommand(cmd, ["--mode", "fast"], {
        prompt: async (rawArgs) => {
          rawArgs.name ??= "from-prompt";
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.name).toBe("from-prompt");
      expect(args.$source?.("name")).toBe("prompt");
      expect(args.$source?.("mode")).toBe("cli");
    });

    it("classifies a local array extended in place by a prompt resolver as prompt", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ tags: arg(z.array(z.string())), mode: arg(z.array(z.string())) }),
        run: runFn,
      });
      const result = await runCommand(cmd, ["--tags", "a", "--mode", "fast"], {
        prompt: async (rawArgs) => {
          (rawArgs.tags as string[]).push("from-prompt");
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.tags).toEqual(["a", "from-prompt"]);
      expect(args.$source?.("tags")).toBe("prompt");
      expect(args.$source?.("mode")).toBe("cli");
    });

    it("classifies a global array extended in place by a prompt resolver as prompt", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({ name: "cmd", run: runFn });
      const result = await runCommand(cmd, ["--tags", "a"], {
        globalArgs: z.object({ tags: arg(z.array(z.string())) }),
        prompt: async (rawArgs) => {
          (rawArgs.tags as string[]).push("from-prompt");
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.tags).toEqual(["a", "from-prompt"]);
      expect(args.$source?.("tags")).toBe("prompt");
    });

    it("classifies a CLI value a prompt resolver deletes in place as default", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ mode: arg(z.string().default("slow")) }),
        run: runFn,
      });
      const result = await runCommand(cmd, ["--mode", "fast"], {
        prompt: async (rawArgs) => {
          delete rawArgs.mode;
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.mode).toBe("slow");
      expect(args.$source?.("mode")).toBe("default");
    });

    it("classifies a global CLI value a prompt resolver clears in place as default", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({ name: "cmd", run: runFn });
      const result = await runCommand(cmd, ["--mode", "fast"], {
        globalArgs: z.object({ mode: arg(z.string().default("slow")) }),
        prompt: async (rawArgs) => {
          rawArgs.mode = undefined;
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.mode).toBe("slow");
      expect(args.$source?.("mode")).toBe("default");
    });

    it("classifies an env value a prompt resolver deletes in place as default", async () => {
      process.env.MODE_ENV = "from-env";
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ mode: arg(z.string().default("slow"), { env: "MODE_ENV" }) }),
        run: runFn,
      });
      const result = await runCommand(cmd, [], {
        prompt: async (rawArgs) => {
          delete rawArgs.mode;
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.mode).toBe("slow");
      expect(args.$source?.("mode")).toBe("default");
    });

    it("keeps CLI and env sources when a prompt resolver echoes parser values back", async () => {
      process.env.MODE_ENV = "from-env";
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.object({
          name: arg(z.string()),
          mode: arg(z.string(), { env: "MODE_ENV" }),
          extra: arg(z.string()),
        }),
        run: runFn,
      });
      const result = await runCommand(cmd, ["--name", "cli-name"], {
        prompt: async (rawArgs) => ({ ...rawArgs, extra: "from-prompt" }),
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.$source?.("name")).toBe("cli");
      expect(args.$source?.("mode")).toBe("env");
      expect(args.extra).toBe("from-prompt");
      expect(args.$source?.("extra")).toBe("prompt");
    });

    it("classifies a global answer set in place by a prompt resolver as prompt", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({ name: "cmd", run: runFn });
      const result = await runCommand(cmd, [], {
        globalArgs: z.object({ token: arg(z.string()) }),
        prompt: async (rawArgs) => {
          rawArgs.token ??= "from-prompt";
          return {};
        },
      });
      expect(result.success).toBe(true);
      const args = runFn.mock.calls[0]?.[0];
      expect(args.token).toBe("from-prompt");
      expect(args.$source?.("token")).toBe("prompt");
    });
  });

  describe("prompt resolver returning undefined", () => {
    it("does not erase a CLI value of the field it chose not to prompt for", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "test",
        args: z.object({ name: arg(z.string()) }),
        run: runFn,
      });
      const prompt = vi.fn().mockResolvedValue({ name: undefined });

      await runCommand(cmd, ["--name", "Alice"], { prompt });

      const args = runFn.mock.calls[0]?.[0];
      expect(args.name).toBe("Alice");
    });
  });

  describe("Help handling", () => {
    it("should show help on --help flag", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "my-cli",
        description: "Test CLI",
        args: z.object({
          verbose: arg(z.boolean().default(false), {
            alias: "v",
            description: "Enable verbose mode",
          }),
        }),
      });

      const result = await runCommand(cmd, ["--help"]);

      expect(console).toHaveBeenCalled();
      const output = console.getLogs()[0] ?? "";
      expect(output).toContain("my-cli");
      expect(output).toContain("Test CLI");
      expect(result.exitCode).toBe(0);
    });

    it("should show help on -h flag", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({ name: "cli" });

      await runCommand(cmd, ["-h"]);

      expect(console).toHaveBeenCalled();
    });

    it("should show --help-all option when subcommands exist", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          build: defineCommand({ name: "build" }),
        },
      });

      await runCommand(cmd, ["--help"]);

      const output = console.getLogs()[0] ?? "";
      expect(output).toContain("--help-all");
    });

    it("should show subcommand options on --help-all", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          build: defineCommand({
            name: "build",
            args: z.object({
              output: arg(z.string().default("dist"), {
                alias: "o",
                description: "Output directory",
              }),
            }),
          }),
        },
      });

      await runCommand(cmd, ["--help-all"]);

      const output = console.getLogs()[0] ?? "";
      expect(output).toContain("build");
      expect(output).toContain("--output");
      expect(output).toContain("Output directory");
    });

    describe("subcommands registered as loader functions", () => {
      const deployCommand = () =>
        defineCommand({
          name: "deploy",
          description: "Deploy the application",
          aliases: ["d"],
          args: z.object({
            env: arg(z.string().default("prod"), { description: "Target environment" }),
          }),
        });

      it("--help loads the direct subcommands, lists their descriptions, and omits aliases that routing cannot resolve", async () => {
        using console = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { deploy: async () => deployCommand() },
        });

        await runCommand(cmd, ["--help"]);

        const output = console.getLogs()[0] ?? "";
        expect(output).toContain("Deploy the application");
        expect(output).not.toContain("deploy, d");
        expect(output).not.toContain("--env");
      });

      it("--help does not load subcommands below the first level", async () => {
        using console = spyOnConsoleLog();
        const loadNested = vi.fn(async () => defineCommand({ name: "push" }));
        const cmd = defineCommand({
          name: "cli",
          subCommands: {
            image: async () =>
              defineCommand({
                name: "image",
                description: "Images",
                subCommands: { push: loadNested },
              }),
          },
        });

        await runCommand(cmd, ["--help"]);

        expect(console.getLogs()[0]).toContain("Images");
        expect(loadNested).not.toHaveBeenCalled();
      });

      it("--help-all loads every level and shows options", async () => {
        using console = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: {
            image: async () =>
              defineCommand({
                name: "image",
                subCommands: { push: async () => deployCommand() },
              }),
          },
        });

        await runCommand(cmd, ["--help-all"]);

        const output = console.getLogs()[0] ?? "";
        expect(output).toContain("Deploy the application");
        expect(output).toContain("--env");
        expect(output).toContain("Target environment");
      });

      it("--help-json includes the loaded subcommands' data", async () => {
        using console = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { deploy: async () => deployCommand() },
        });

        await runCommand(cmd, ["--help-json"]);

        const data = JSON.parse(console.getLogs()[0] ?? "");
        expect(data.subcommands[0].unresolved).toBeUndefined();
        expect(data.subcommands[0].aliases).toBeUndefined();
        expect(data.subcommands[0].data.description).toBe("Deploy the application");
        expect(data.subcommands[0].data.options[0].name).toBe("env");
      });

      it("keeps listing a subcommand whose loader throws, by name only", async () => {
        using console = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: {
            broken: async () => {
              throw new Error("boom");
            },
          },
        });

        await runCommand(cmd, ["--help"]);

        expect(console.getLogs()[0]).toContain("broken");
      });

      it("calls a loader registered under several parents only once", async () => {
        using console = spyOnConsoleLog();
        const shared = vi.fn(async () => defineCommand({ name: "push", description: "Push it" }));
        const cmd = defineCommand({
          name: "cli",
          subCommands: {
            push: shared,
            image: async () => defineCommand({ name: "image", subCommands: { push: shared } }),
            chart: async () => defineCommand({ name: "chart", subCommands: { push: shared } }),
          },
        });

        await runCommand(cmd, ["--help-all"]);

        expect(console.getLogs()[0]).toContain("Push it");
        expect(shared).toHaveBeenCalledTimes(1);
      });

      it("keeps listing a subcommand whose loader throws synchronously, by name only", async () => {
        using console = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: {
            broken: () => {
              throw new Error("boom");
            },
          },
        });

        const result = await runCommand(cmd, ["--help"]);

        expect(result.success).toBe(true);
        expect(console.getLogs()[0]).toContain("broken");
      });

      it("still prints help when a loader returns a command that contains the loader again", async () => {
        const loop: AnyCommand = defineCommand({
          name: "loop",
          description: "Loops back",
          subCommands: {},
        });
        // The bound stops a regression from looping forever. The loader fallback swallows what the
        // bound throws, so the call counts asserted below are what fail the test
        const load = vi.fn(async () => {
          if (load.mock.calls.length > 20) throw new Error("loaded more than once");
          return loop;
        });
        (loop.subCommands as Record<string, unknown>).self = load;
        const cmd = defineCommand({ name: "cli", subCommands: { loop: load } });

        for (const flag of ["--help", "--help-all"]) {
          load.mockClear();
          using console = spyOnConsoleLog();
          const result = await runCommand(cmd, [flag]);
          expect(result.success).toBe(true);
          expect(console.getLogs()[0]).toContain("Loops back");
          expect(load).toHaveBeenCalledTimes(1);
        }

        load.mockClear();
        using console = spyOnConsoleLog();
        await runCommand(cmd, ["--help-json"]);
        expect(load).toHaveBeenCalledTimes(1);
        const data = JSON.parse(console.getLogs()[0] ?? "");
        expect(data.subcommands[0].data.description).toBe("Loops back");
        expect(data.subcommands[0].data.subcommands[0]).toEqual({ name: "self", unresolved: true });
      });

      it("does not call loaders of hidden subcommands", async () => {
        using console = spyOnConsoleLog();
        const loadHidden = vi.fn(async () => defineCommand({ name: "secret" }));
        const cmd = defineCommand({
          name: "cli",
          subCommands: { __secret: loadHidden },
        });

        await runCommand(cmd, ["--help"]);

        expect(console.getLogs()[0]).not.toContain("secret");
        expect(loadHidden).not.toHaveBeenCalled();
      });
    });

    it("should show subcommand help on subcmd --help", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          build: defineCommand({
            name: "build",
            description: "Build the project",
            args: z.object({
              output: arg(z.string().default("dist"), { alias: "o" }),
            }),
          }),
        },
      });

      await runCommand(cmd, ["build", "--help"]);

      const output = console.getLogs()[0] ?? "";
      expect(output).toContain("build");
      expect(output).toContain("Build the project");
      expect(output).toContain("--output");
    });

    it("should print structured JSON help on --help-json", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "my-cli",
        description: "Test CLI",
        args: z.object({
          verbose: arg(z.boolean().default(false), {
            alias: "v",
            description: "Enable verbose mode",
          }),
        }),
      });

      const result = await runCommand(cmd, ["--help-json"]);

      const output = console.getLogs()[0] ?? "";
      const data = JSON.parse(output);
      expect(data.name).toBe("my-cli");
      expect(data.description).toBe("Test CLI");
      expect(data.options).toEqual([
        expect.objectContaining({ name: "verbose", alias: ["v"], defaultValue: false }),
      ]);
      expect(result.exitCode).toBe(0);
    });

    it("should include the full recursive subcommand tree on the root --help-json", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          config: defineCommand({
            name: "config",
            subCommands: {
              get: defineCommand({
                name: "get",
                description: "Get config value",
              }),
            },
          }),
        },
      });

      await runCommand(cmd, ["--help-json"]);

      const data = JSON.parse(console.getLogs()[0] ?? "");
      expect(data.subcommands[0].name).toBe("config");
      expect(data.subcommands[0].data.subcommands[0].data.description).toBe("Get config value");
    });

    it("should prefer --help-json over --help-all when both flags are given", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({ name: "cli" });

      await runCommand(cmd, ["--help-all", "--help-json"]);

      const output = console.getLogs()[0] ?? "";
      expect(() => JSON.parse(output)).not.toThrow();
    });

    it("should show subcommand JSON help with the right commandPath/rootName on subcmd --help-json", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          build: defineCommand({
            name: "build",
            description: "Build the project",
            args: z.object({
              output: arg(z.string().default("dist"), { alias: "o" }),
            }),
          }),
        },
      });

      await runCommand(cmd, ["build", "--help-json"]);

      const data = JSON.parse(console.getLogs()[0] ?? "");
      expect(data.commandPath).toEqual(["build"]);
      expect(data.rootName).toBe("cli");
      expect(data.usage.commandName).toBe("cli build");
      expect(data.description).toBe("Build the project");
    });

    it("should include global options in --help-json when globalArgs is configured", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({ name: "cli" });

      await runCommand(cmd, ["--help-json"], {
        globalArgs: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v", description: "Verbose output" }),
        }),
      });

      const data = JSON.parse(console.getLogs()[0] ?? "");
      expect(data.globalOptions).toEqual([
        expect.objectContaining({ name: "verbose", description: "Verbose output" }),
      ]);
    });
  });

  describe("Validation errors", () => {
    it("should show error for invalid arguments", async () => {
      using _consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          port: z.coerce.number(),
        }),
      });

      const result = await runCommand(cmd, ["--port", "not-a-number"]);

      expect(result.exitCode).toBe(2);
    });

    it("should fail with the usage exit code when global args are invalid", async () => {
      using _consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({ name: "test", run: () => {} });

      const result = await runCommand(cmd, [], {
        globalArgs: z.object({ token: arg(z.string()) }),
      });

      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
    });

    it("should show error for missing required arguments", async () => {
      using _consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = await runCommand(cmd, []);

      expect(result.exitCode).toBe(2);
    });

    it("should not display validation errors directly via console.error in runCommand", async () => {
      using consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = await runCommand(cmd, []);

      expect(result.exitCode).toBe(2);
      expect(result.success).toBe(false);
      // runCommand (programmatic API) should NOT display errors itself;
      // it should only return them in result.error for the caller to handle
      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it("should return validation error message in result.error for caller to handle", async () => {
      using _consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          name: z.string(),
        }),
      });

      const result = await runCommand(cmd, []);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toContain("name");
      }
    });

    it("should not display errors directly for unknown flags in strict mode", async () => {
      using consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "test",
        args: z.strictObject({
          verbose: z.boolean().default(false),
        }),
      });

      const result = await runCommand(cmd, ["--unknown-flag"]);

      expect(result.success).toBe(false);
      // runCommand should NOT display errors itself
      expect(consoleSpy).not.toHaveBeenCalled();
    });
  });

  describe("Subcommand routing", () => {
    it("should route to subcommand", async () => {
      const buildFn = vi.fn();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          build: defineCommand({
            name: "build",
            args: z.object({
              watch: arg(z.boolean().default(false), { alias: "w" }),
            }),
            run: buildFn,
          }),
        },
      });

      await runCommand(cmd, ["build", "--watch"]);

      expect(buildFn).toHaveBeenCalledWith({ watch: true });
    });

    it("should show help when subcommand not specified", async () => {
      using console = spyOnConsoleLog();

      const cmd = defineCommand({
        name: "cli",
        subCommands: {
          build: defineCommand({ name: "build" }),
        },
      });

      await runCommand(cmd, []);

      expect(console).toHaveBeenCalled();
    });

    describe("defaultSubCommand", () => {
      it("routes to the default subcommand when none is specified", async () => {
        const subFn = vi.fn();

        const cmd = defineCommand({
          name: "group",
          subCommands: {
            sub: defineCommand({ name: "sub", run: subFn }),
          },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(cmd, []);

        expect(subFn).toHaveBeenCalled();
        expect(result.success).toBe(true);
      });

      it("does not show help when a defaultSubCommand is set", async () => {
        using console = spyOnConsoleLog();
        const subFn = vi.fn();

        const cmd = defineCommand({
          name: "group",
          subCommands: {
            sub: defineCommand({ name: "sub", run: subFn }),
          },
          defaultSubCommand: "sub",
        });

        await runCommand(cmd, []);

        expect(console).not.toHaveBeenCalled();
      });

      it("still routes explicitly-named subcommands normally", async () => {
        const subFn = vi.fn();
        const otherFn = vi.fn();

        const cmd = defineCommand({
          name: "group",
          subCommands: {
            sub: defineCommand({ name: "sub", run: subFn }),
            other: defineCommand({ name: "other", run: otherFn }),
          },
          defaultSubCommand: "sub",
        });

        await runCommand(cmd, ["other"]);

        expect(otherFn).toHaveBeenCalled();
        expect(subFn).not.toHaveBeenCalled();
      });

      it("reports the default subcommand's own name via $invocation, with commandPath extended", async () => {
        const subFn = vi.fn();
        const sub = defineCommand({ name: "sub", run: subFn });
        const root = defineCommand({
          name: "group",
          subCommands: { sub },
          defaultSubCommand: "sub",
        });

        await runCommand(root, []);

        const args = subFn.mock.calls[0]?.[0];
        expect(args.$invocation).toEqual({ name: "sub" });
      });

      it("inherits the parent's globalArgs value into the default subcommand", async () => {
        const subFn = vi.fn();
        const sub = defineCommand({
          name: "sub",
          run: subFn,
        });
        const root = defineCommand({
          name: "group",
          subCommands: { sub },
          defaultSubCommand: "sub",
        });

        await runCommand(root, ["--verbose"], {
          globalArgs: z.object({ verbose: arg(z.boolean().default(false)) }),
        });

        const args = subFn.mock.calls[0]?.[0];
        expect(args.verbose).toBe(true);
      });

      it("shows the group's own help instead of routing to defaultSubCommand when --help is passed", async () => {
        using console = spyOnConsoleLog();
        const subFn = vi.fn();
        const sub = defineCommand({ name: "sub", run: subFn });
        const root = defineCommand({
          name: "group",
          subCommands: { sub },
          defaultSubCommand: "sub",
        });

        await runCommand(root, ["--help"]);

        expect(console).toHaveBeenCalled();
        expect(subFn).not.toHaveBeenCalled();
      });

      it("rejects an unknown flag under the group's own strict schema instead of routing to defaultSubCommand", async () => {
        using console = spyOnConsoleLog();
        const subFn = vi.fn();
        const sub = defineCommand({ name: "sub", run: subFn });
        const root = defineCommand({
          name: "group",
          args: z.strictObject({}),
          subCommands: { sub },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(root, ["--typo"]);

        expect(subFn).not.toHaveBeenCalled();
        expect(console).not.toHaveBeenCalled();
        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown flags: typo");
        }
      });

      it("warns about an unknown flag under the group's own strip schema and routes to defaultSubCommand", async () => {
        using consoleError = spyOnConsoleError();
        const subFn = vi.fn();
        const sub = defineCommand({ name: "sub", run: subFn });
        const root = defineCommand({
          name: "group",
          args: z.object({}),
          subCommands: { sub },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(root, ["--typo"]);

        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("typo"));
        expect(subFn).toHaveBeenCalled();
        expect(result.success).toBe(true);
      });

      it("reports a token after an unknown flag under the group's own schema as an unknown subcommand", async () => {
        using _consoleSpy = spyOnConsoleError();
        const root = defineCommand({
          name: "group",
          args: z.object({}),
          subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
        });

        const result = await runCommand(root, ["--typo", "value"]);

        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown subcommand: value");
        }
      });

      it("does not route to defaultSubCommand when a subcommand follows an unknown flag under the group's own schema", async () => {
        using _consoleErrorSpy = spyOnConsoleError();
        using _consoleWarnSpy = spyOnConsoleWarn();
        const subFn = vi.fn();
        const root = defineCommand({
          name: "group",
          args: z.object({}),
          subCommands: {
            sub: defineCommand({ name: "sub", run: subFn }),
            deploy: defineCommand({ name: "deploy", run: () => {} }),
          },
          defaultSubCommand: "sub",
        });

        await runCommand(root, ["--dry-rn", "deploy"]);

        expect(subFn).not.toHaveBeenCalled();
      });

      it("reads the value of a known option under the group's own schema", async () => {
        const subFn = vi.fn();
        const root = defineCommand({
          name: "group",
          args: z.strictObject({ profile: z.string().optional() }),
          subCommands: { sub: defineCommand({ name: "sub", run: subFn }) },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(root, ["--profile", "dev"]);

        expect(result.success).toBe(true);
        expect(subFn).toHaveBeenCalled();
      });

      it("resolves a lazy-loaded defaultSubCommand", async () => {
        const subFn = vi.fn();
        const subMeta = defineCommand({ name: "sub" });
        const lazySub = lazy(subMeta, async () => defineCommand({ name: "sub", run: subFn }));
        const root = defineCommand({
          name: "group",
          subCommands: { sub: lazySub },
          defaultSubCommand: "sub",
        });

        await runCommand(root, []);

        expect(subFn).toHaveBeenCalled();
      });

      it("surfaces a run+defaultSubCommand conflict as a runtime validation failure", async () => {
        using _consoleSpy = spyOnConsoleError();
        const sub = defineCommand({ name: "sub", run: () => {} });
        const broken = {
          name: "group",
          subCommands: { sub },
          run: () => {},
          defaultSubCommand: "sub",
        } as unknown as AnyCommand;

        const result = await runCommand(broken, []);

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.name).toBe("DefaultSubCommandError");
        }
      });

      it("falls back to help instead of crashing when defaultSubCommand names an unregistered key under skipValidation", async () => {
        using console = spyOnConsoleLog();
        const sub = defineCommand({ name: "sub", run: () => {} });
        const broken = {
          name: "group",
          subCommands: { sub },
          defaultSubCommand: "other",
        } as unknown as AnyCommand;

        const result = await runCommand(broken, [], { skipValidation: true });

        expect(result.success).toBe(true);
        expect(console).toHaveBeenCalled();
      });
    });

    describe("group without args invoked without a subcommand", () => {
      it("rejects an unknown flag under a strict globalArgs schema", async () => {
        using console = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
        });

        const result = await runCommand(cmd, ["--bogus"], {
          globalArgs: z.strictObject({ verbose: arg(z.boolean().default(false)) }),
        });

        expect(console).not.toHaveBeenCalled();
        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown flags: bogus");
        }
      });

      it("rejects an unknown flag under a strict globalArgs schema instead of routing to defaultSubCommand", async () => {
        const subFn = vi.fn();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: subFn }) },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(cmd, ["--bogus"], {
          globalArgs: z.strictObject({ verbose: arg(z.boolean().default(false)) }),
        });

        expect(subFn).not.toHaveBeenCalled();
        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown flags: bogus");
        }
      });

      it("warns about an unknown flag and shows help without a strict globalArgs schema", async () => {
        using consoleLog = spyOnConsoleLog();
        using consoleError = spyOnConsoleError();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
        });

        const result = await runCommand(cmd, ["--bogus"]);

        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("Unknown option"));
        expect(consoleLog).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
        expect(result.success).toBe(true);
      });

      it("warns about an unknown flag and routes to defaultSubCommand without a strict globalArgs schema", async () => {
        using consoleError = spyOnConsoleError();
        const subFn = vi.fn();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: subFn }) },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(cmd, ["--bogus"]);

        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("Unknown option"));
        expect(subFn).toHaveBeenCalled();
        expect(result.success).toBe(true);
      });

      it("does not report combined short global flags as unknown under a strict globalArgs schema", async () => {
        using consoleLog = spyOnConsoleLog();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
        });

        const result = await runCommand(cmd, ["-vq"], {
          globalArgs: z.strictObject({
            verbose: arg(z.boolean().default(false), { alias: "v" }),
            quiet: arg(z.boolean().default(false), { alias: "q" }),
          }),
        });

        expect(consoleLog).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
        expect(result.success).toBe(true);
      });

      it("reports only the unknown flag in combined short options with a global option's attached value", async () => {
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
        });

        const result = await runCommand(cmd, ["-xn5"], {
          globalArgs: z.strictObject({ name: arg(z.string().default("x"), { alias: "n" }) }),
        });

        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown flags: x");
        }
      });

      it("reads short global options with an attached value, alone or combined, under a strict globalArgs schema", async () => {
        using consoleLog = spyOnConsoleLog();
        const subFn = vi.fn();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: subFn }) },
        });
        const globalArgs = z.strictObject({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
          name: arg(z.string().default("x"), { alias: "n" }),
        });

        const groupResult = await runCommand(cmd, ["-n5"], { globalArgs });
        const subResult = await runCommand(cmd, ["-vn5", "sub"], { globalArgs });

        expect(groupResult.success).toBe(true);
        expect(consoleLog).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
        expect(subResult.success).toBe(true);
        expect(subFn).toHaveBeenCalledWith(expect.objectContaining({ verbose: true, name: "5" }));
      });

      it("rejects an unknown flag given to a nested group under a strict globalArgs schema", async () => {
        const cmd = defineCommand({
          name: "cli",
          subCommands: {
            group: defineCommand({
              name: "group",
              subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
            }),
          },
        });

        const result = await runCommand(cmd, ["group", "--bogus"], {
          globalArgs: z.strictObject({ verbose: arg(z.boolean().default(false)) }),
        });

        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown flags: bogus");
        }
      });

      it("silently routes to defaultSubCommand past an unknown flag under a passthrough globalArgs schema", async () => {
        using consoleError = spyOnConsoleError();
        const subFn = vi.fn();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: subFn }) },
          defaultSubCommand: "sub",
        });

        const result = await runCommand(cmd, ["--bogus"], {
          globalArgs: z.looseObject({ verbose: arg(z.boolean().default(false)) }),
        });

        expect(consoleError).not.toHaveBeenCalled();
        expect(subFn).toHaveBeenCalled();
        expect(result.success).toBe(true);
      });

      it("reports an unknown subcommand before an unknown flag given after it", async () => {
        const cmd = defineCommand({
          name: "cli",
          subCommands: { deploy: defineCommand({ name: "deploy", run: () => {} }) },
        });

        const result = await runCommand(cmd, ["deplyo", "--dry-run"], {
          globalArgs: z.strictObject({ verbose: arg(z.boolean().default(false)) }),
        });

        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown subcommand: deplyo. Did you mean: deploy?");
        }
      });

      it("reports a token after an unknown flag as an unknown subcommand", async () => {
        using _consoleSpy = spyOnConsoleError();
        const cmd = defineCommand({
          name: "cli",
          subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
        });

        const result = await runCommand(cmd, ["--bogus", "value"]);

        expect(result.exitCode).toBe(2);
        if (!result.success) {
          expect(result.error.message).toBe("Unknown subcommand: value");
        }
      });

      describe("global option values", () => {
        const originalEnv = process.env;
        const globalArgs = z.object({
          json: arg(z.boolean().default(false), { env: "GROUP_TEST_JSON" }),
        });
        const cli = defineCommand({
          name: "cli",
          subCommands: {
            group: defineCommand({
              name: "group",
              subCommands: { sub: defineCommand({ name: "sub", run: () => {} }) },
            }),
          },
        });

        beforeEach(() => {
          process.env = { ...originalEnv };
        });

        afterEach(() => {
          process.env = originalEnv;
        });

        it("rejects an invalid global option value instead of showing help", async () => {
          using console = spyOnConsoleLog();

          const result = await runCommand(cli, ["--json=yes"], { globalArgs });

          expect(console).not.toHaveBeenCalled();
          expect(result.exitCode).toBe(2);
          if (!result.success) {
            expect(result.error.message).toContain("json");
          }
        });

        it("rejects an invalid global option value given through its environment variable", async () => {
          using console = spyOnConsoleLog();
          process.env.GROUP_TEST_JSON = "maybe";

          const result = await runCommand(cli, [], { globalArgs });

          expect(console).not.toHaveBeenCalled();
          expect(result.exitCode).toBe(2);
          if (!result.success) {
            expect(result.error.message).toContain("json");
          }
        });

        it("rejects an invalid global option value given to a nested group", async () => {
          using console = spyOnConsoleLog();

          const result = await runCommand(cli, ["group", "--json=yes"], { globalArgs });

          expect(console).not.toHaveBeenCalled();
          expect(result.exitCode).toBe(2);
        });

        it("shows help when a required global option is missing", async () => {
          using console = spyOnConsoleLog();

          const result = await runCommand(cli, ["--json"], {
            globalArgs: globalArgs.extend({ token: z.string() }),
          });

          expect(console).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
          expect(result.success).toBe(true);
        });
      });
    });
  });

  describe("Unknown flags", () => {
    it("should warn about unknown flags with default z.object (strip mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          verbose: z.boolean().default(false),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--unknown-flag"]);

      // Strip mode: should warn but continue execution
      expect(consoleSpy).toHaveBeenCalled();
      const output = consoleSpy.mock.calls[0]?.[0] ?? "";
      expect(output).toContain("Warning");
      expect(output).toContain("unknown-flag");
      expect(runFn).toHaveBeenCalled(); // Command should still run
      expect(result.success).toBe(true);
    });

    it("should error on unknown flags with z.strictObject (strict mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.strictObject({
          verbose: z.boolean().default(false),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--unknown-flag"]);

      // Strict mode: should error and not continue execution
      // runCommand (programmatic API) should not display errors directly
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).not.toHaveBeenCalled(); // Command should not run
      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
      if (!result.success) {
        expect(result.error.message).toContain("Unknown flags");
        expect(result.error.message).not.toContain("Warning");
      }
    });

    it("should error on unknown flags with z.object().strict()", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z
          .object({
            verbose: z.boolean().default(false),
          })
          .strict(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--unknown-flag"]);

      // Strict mode: should error and not continue execution
      // runCommand (programmatic API) should not display errors directly
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
    });

    it("should silently ignore unknown flags with z.looseObject (passthrough mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.looseObject({
          verbose: z.boolean().default(false),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--unknown-flag"]);

      // Passthrough mode: should silently ignore and continue execution
      expect(consoleSpy).not.toHaveBeenCalled(); // No warning
      expect(runFn).toHaveBeenCalled(); // Command should run
      expect(result.success).toBe(true);
    });

    it("should silently ignore unknown flags with z.object().passthrough()", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z
          .object({
            verbose: z.boolean().default(false),
          })
          .passthrough(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--unknown-flag"]);

      // Passthrough mode: should silently ignore and continue execution
      expect(consoleSpy).not.toHaveBeenCalled(); // No warning
      expect(runFn).toHaveBeenCalled(); // Command should run
      expect(result.success).toBe(true);
    });

    // Short option (alias) tests
    it("should warn about unknown short flags with default z.object (strip mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.object({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["-x"]); // Unknown short flag

      // Strip mode: should warn but continue execution
      expect(consoleSpy).toHaveBeenCalled();
      const output = consoleSpy.mock.calls[0]?.[0] ?? "";
      expect(output).toContain("Warning");
      expect(runFn).toHaveBeenCalled();
      expect(result.success).toBe(true);
    });

    it("should error on unknown short flags with z.strictObject (strict mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.strictObject({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["-x"]); // Unknown short flag

      // Strict mode: should error and not continue execution
      // runCommand (programmatic API) should not display errors directly
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
    });

    it("should silently ignore unknown short flags with z.looseObject (passthrough mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "test",
        args: z.looseObject({
          verbose: arg(z.boolean().default(false), { alias: "v" }),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["-x"]); // Unknown short flag

      // Passthrough mode: should silently ignore and continue execution
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).toHaveBeenCalled();
      expect(result.success).toBe(true);
    });
  });
});

describe("runMain displayErrors", () => {
  it("should display errors by default", async () => {
    using _argv = useArgv(["node", "test"]);
    using consoleSpy = spyOnConsoleError();
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const cmd = defineCommand({
      name: "test",
      args: z.object({
        name: z.string(),
      }),
    });

    await runMain(cmd);

    expect(exitSpy).toHaveBeenCalledWith(2);
    expect(consoleSpy).toHaveBeenCalled();
    expect(consoleSpy.getLogs().join("\n")).toContain("name");
  });

  it("should suppress errors when displayErrors is false", async () => {
    using _argv = useArgv(["node", "test"]);
    using consoleSpy = spyOnConsoleError();
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const cmd = defineCommand({
      name: "test",
      args: z.object({
        name: z.string(),
      }),
    });

    await runMain(cmd, { displayErrors: false });

    expect(exitSpy).toHaveBeenCalledWith(2);
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it("should exit with 1 when the command fails while running", async () => {
    using _argv = useArgv(["node", "test"]);
    using _consoleSpy = spyOnConsoleError();
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const cmd = defineCommand({
      name: "test",
      run: () => {
        throw new Error("boom");
      },
    });

    await runMain(cmd);

    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});

describe("runMain deps", () => {
  it("passes deps to run as args.$deps", async () => {
    using _argv = useArgv(["node", "test"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const runFn = vi.fn();
    const deps = { now: () => 1 };

    await runMain(defineCommand({ name: "test", run: runFn }), { deps });

    expect(runFn.mock.calls[0]?.[0].$deps).toBe(deps);
  });
});

describe("runMain internal subcommand bypass", () => {
  it("skips user setup/cleanup/prompt for `__`-prefixed registered subcommands", async () => {
    using _argv = useArgv(["node", "test", "__internal"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const setup = vi.fn();
    const cleanup = vi.fn();
    const prompt = vi.fn();
    let internalRan = false;

    const internal = defineCommand({
      name: "__internal",
      run: () => {
        internalRan = true;
      },
    });

    const cmd = defineCommand({
      name: "test",
      run: () => {},
      subCommands: { __internal: internal },
    });

    await runMain(cmd, { setup, cleanup, prompt });

    expect(internalRan).toBe(true);
    expect(setup).not.toHaveBeenCalled();
    expect(cleanup).not.toHaveBeenCalled();
    expect(prompt).not.toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("still runs user setup/cleanup for ordinary subcommands", async () => {
    using _argv = useArgv(["node", "test", "regular"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const setup = vi.fn();
    const cleanup = vi.fn();

    const regular = defineCommand({ name: "regular", run: () => {} });
    const cmd = defineCommand({
      name: "test",
      run: () => {},
      subCommands: { regular },
    });

    await runMain(cmd, { setup, cleanup });

    expect(setup).toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("does not bypass when an unregistered `__`-prefixed positional is passed", async () => {
    // Defense in depth: we only bypass for subcommands that are actually
    // registered, so a stray `__foo` argument doesn't accidentally skip
    // user lifecycle.
    using _argv = useArgv(["node", "test", "__not-registered"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const setup = vi.fn();
    const cmd = defineCommand({ name: "test", run: () => {} });

    await runMain(cmd, { setup });

    expect(setup).toHaveBeenCalled();
  });

  it("does not bypass for `__proto__` and other Object.prototype-inherited names", async () => {
    // A bare `command.subCommands?.[firstPositional]` lookup resolves
    // `__proto__`, `__defineGetter__`, etc. through the prototype chain even
    // though no such subcommand is registered, silently bypassing lifecycle
    // hooks for an unrelated typo'd invocation. Requires a command with at
    // least one registered subcommand, otherwise `subCommands` itself is
    // `undefined` and the optional-chained lookup short-circuits before
    // ever touching the prototype chain.
    using _argv = useArgv(["node", "test", "__proto__"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const setup = vi.fn();
    const regular = defineCommand({ name: "regular", run: () => {} });
    const cmd = defineCommand({
      name: "test",
      run: () => {},
      subCommands: { regular },
    });

    await runMain(cmd, { setup });

    expect(setup).toHaveBeenCalled();
  });

  it("does not bypass when `__name` appears as a global option *value*", async () => {
    // `--name __internal` is a value for --name, not the subcommand
    // token. Without schema-aware scanning, the naive
    // "first non-flag token" check would mistakenly bypass lifecycle
    // for ordinary invocations whose option values happen to start
    // with `__`.
    using _argv = useArgv(["node", "test", "--name", "__internal"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const setup = vi.fn();
    const internal = defineCommand({ name: "__internal", run: () => {} });
    const cmd = defineCommand({
      name: "test",
      run: () => {},
      subCommands: { __internal: internal },
    });

    await runMain(cmd, {
      setup,
      globalArgs: z.object({ name: arg(z.string().optional(), {}) }),
    });

    expect(setup).toHaveBeenCalled();
  });
});

describe("runMain onUnknownSubcommand", () => {
  it("invokes the handler with the unknown name and forwarded args, exiting with its code", async () => {
    using _argv = useArgv(["node", "test", "plugin-name", "foo", "--bar"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockResolvedValue(3);
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: [],
      name: "plugin-name",
      args: ["foo", "--bar"],
      precedingArgs: [],
    });
    expect(exitSpy).toHaveBeenCalledWith(3);
  });

  it("forwards --help when it follows the unknown name", async () => {
    using _argv = useArgv(["node", "test", "plugin-name", "--help"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: [],
      name: "plugin-name",
      args: ["--help"],
      precedingArgs: [],
    });
  });

  it("collects global option tokens typed before the plugin name into precedingArgs", async () => {
    using _argv = useArgv(["node", "test", "--name", "value", "plugin-name", "foo"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z.object({ name: arg(z.string().optional(), {}) }),
    });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: [],
      name: "plugin-name",
      args: ["foo"],
      precedingArgs: ["--name", "value"],
    });
  });

  it("does not invoke the handler for known subcommands", async () => {
    using _argv = useArgv(["node", "test", "known"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const knownRun = vi.fn();
    const known = defineCommand({ name: "known", run: knownRun });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(knownRun).toHaveBeenCalled();
  });

  it("does not dispatch when the command has its own run (positional is a real arg)", async () => {
    using _argv = useArgv(["node", "test", "some-value"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const rootRun = vi.fn();
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({
      name: "test",
      args: z.object({ value: arg(z.string().optional(), { positional: true }) }),
      subCommands: { known },
      run: rootRun,
    });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(rootRun).toHaveBeenCalled();
  });

  it("does not dispatch under a nested command that has its own run", async () => {
    using _argv = useArgv(["node", "test", "parent", "some-value"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const parentRun = vi.fn();
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({
      name: "parent",
      args: z.object({ value: arg(z.string().optional(), { positional: true }) }),
      subCommands: { child },
      run: parentRun,
    });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(parentRun).toHaveBeenCalled();
  });

  it("falls back to default behavior when the handler returns undefined", async () => {
    using _argv = useArgv(["node", "test", "plugin-name"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(undefined);
    const setup = vi.fn();
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand, setup });

    expect(onUnknownSubcommand).toHaveBeenCalled();
    // Not handled → host CLI lifecycle proceeds (setup runs, help is shown).
    expect(setup).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalled();
  });

  it("does not invoke the handler when no positional is present", async () => {
    using _argv = useArgv(["node", "test", "--help"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
  });

  it("shows help even when a suppressed global negation is present", async () => {
    using _argv = useArgv(["node", "test", "--no-cache", "--help"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    using logSpy = spyOnConsoleLog();
    using errorSpy = spyOnConsoleError();

    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, {
      globalArgs: z.object({
        cache: arg(z.boolean().default(true)),
      }),
    });

    expect(logSpy.getLogs().join("\n")).toContain("test");
    expect(errorSpy.getLogs().join("\n")).not.toContain("Unknown option: no-cache");
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("does not treat a global option value as an unknown subcommand", async () => {
    using _argv = useArgv(["node", "test", "--name", "value"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z.object({ name: arg(z.string().optional(), {}) }),
    });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
  });

  it("does not dispatch when --help precedes the unknown name", async () => {
    // `--help plugin` is a request for help, not plugin dispatch: the builtin
    // flag must stop positional scanning so `plugin` isn't misclassified.
    using _argv = useArgv(["node", "test", "--help", "plugin"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
  });

  it("does not dispatch an unknown flag *value* as the unknown subcommand", async () => {
    // `--unknown value` has no global flag named `unknown`; scanning must stop
    // there rather than treating `value` as the first positional.
    using _argv = useArgv(["node", "test", "--unknown", "value"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
  });

  it("does not dispatch past a stripped global suppressed negation", async () => {
    using _argv = useArgv(["node", "test", "--no-cache", "plugin-name"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    using _logSpy = spyOnConsoleLog();
    using errorSpy = spyOnConsoleError();

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z.object({
        cache: arg(z.boolean().default(true)),
      }),
    });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(errorSpy.getLogs().join("\n")).toContain("Unknown option: no-cache");
  });

  it("dispatches past a passthrough global suppressed negation", async () => {
    using _argv = useArgv(["node", "test", "--no-cache", "plugin-name", "--flag"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z
        .object({
          cache: arg(z.boolean().default(true)),
        })
        .passthrough(),
    });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: [],
      name: "plugin-name",
      args: ["--flag"],
      precedingArgs: ["--no-cache"],
    });
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("does not dispatch past a strict global suppressed negation", async () => {
    using _argv = useArgv(["node", "test", "--no-cache", "plugin-name"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const known = defineCommand({ name: "known", run: () => {} });
    const cmd = defineCommand({ name: "test", subCommands: { known } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z
        .object({
          cache: arg(z.boolean().default(true)),
        })
        .strict(),
    });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(2);
  });

  it("dispatches for an unknown subcommand nested under a known parent", async () => {
    using _argv = useArgv(["node", "test", "parent", "plugin-name", "rest", "--flag"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockResolvedValue(5);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["parent"],
      name: "plugin-name",
      args: ["rest", "--flag"],
      precedingArgs: [],
    });
    expect(exitSpy).toHaveBeenCalledWith(5);
  });

  it("excludes stripped suppressed tokens from precedingArgs", async () => {
    using _argv = useArgv(["node", "test", "--no-cache", "parent", "plugin-name"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    using _errorSpy = spyOnConsoleError();

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z.object({
        cache: arg(z.boolean().default(true)),
      }),
    });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["parent"],
      name: "plugin-name",
      args: [],
      precedingArgs: [],
    });
  });

  it("accumulates precedingArgs across traversed levels for nested dispatch", async () => {
    using _argv = useArgv([
      "node",
      "test",
      "--name",
      "value",
      "parent",
      "--flag",
      "plugin-name",
      "rest",
    ]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z.object({
        name: arg(z.string().optional(), {}),
        flag: arg(z.boolean().default(false)),
      }),
    });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["parent"],
      name: "plugin-name",
      args: ["rest"],
      precedingArgs: ["--name", "value", "--flag"],
    });
  });

  it("forwards suppressed-global-shaped args after a nested plugin name", async () => {
    using _argv = useArgv(["node", "test", "parent", "plugin-name", "--no-cache"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z
        .object({
          cache: arg(z.boolean().default(true)),
        })
        .strict(),
    });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["parent"],
      name: "plugin-name",
      args: ["--no-cache"],
      precedingArgs: [],
    });
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("does not dispatch nested plugin past a stripped global suppressed negation", async () => {
    using _argv = useArgv(["node", "test", "parent", "--no-cache", "plugin-name"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    using _logSpy = spyOnConsoleLog();
    using errorSpy = spyOnConsoleError();

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z.object({
        cache: arg(z.boolean().default(true)),
      }),
    });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(errorSpy.getLogs().join("\n")).toContain("Unknown option: no-cache");
  });

  it("dispatches nested plugin past a passthrough global suppressed negation", async () => {
    using _argv = useArgv(["node", "test", "parent", "--no-cache", "plugin-name", "rest"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, {
      onUnknownSubcommand,
      globalArgs: z
        .object({
          cache: arg(z.boolean().default(true)),
        })
        .passthrough(),
    });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["parent"],
      name: "plugin-name",
      args: ["rest"],
      precedingArgs: ["--no-cache"],
    });
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("forwards --help to a nested plugin instead of showing parent help", async () => {
    using _argv = useArgv(["node", "test", "parent", "plugin-name", "--help"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["parent"],
      name: "plugin-name",
      args: ["--help"],
      precedingArgs: [],
    });
  });

  it("does not dispatch for a known nested subcommand", async () => {
    using _argv = useArgv(["node", "test", "parent", "child"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const childRun = vi.fn();
    const child = defineCommand({ name: "child", run: childRun });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(childRun).toHaveBeenCalled();
  });

  it("runs global cleanup before exiting on nested plugin dispatch", async () => {
    // At the nested level, global setup has already run, so the dispatch exit
    // path must run cleanup too — otherwise setup-acquired resources leak.
    using _argv = useArgv(["node", "test", "parent", "plugin-name"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockResolvedValue(0);
    const setup = vi.fn();
    const cleanup = vi.fn();
    const child = defineCommand({ name: "child", run: () => {} });
    const parent = defineCommand({ name: "parent", subCommands: { child } });
    const cmd = defineCommand({ name: "test", subCommands: { parent } });

    await runMain(cmd, { onUnknownSubcommand, setup, cleanup });

    expect(onUnknownSubcommand).toHaveBeenCalled();
    expect(setup).toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalled();
  });
});

describe("runMain defaultSubCommand and onUnknownSubcommand", () => {
  it("routes a bare root invocation to defaultSubCommand instead of plugin dispatch", async () => {
    using _argv = useArgv(["node", "test"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const subFn = vi.fn();
    const sub = defineCommand({ name: "sub", run: subFn });
    const cmd = defineCommand({ name: "test", subCommands: { sub }, defaultSubCommand: "sub" });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(subFn).toHaveBeenCalled();
  });

  it("still dispatches an explicit unknown root subcommand even when defaultSubCommand is set", async () => {
    using _argv = useArgv(["node", "test", "plugin-name", "--flag"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(3);
    const subFn = vi.fn();
    const sub = defineCommand({ name: "sub", run: subFn });
    const cmd = defineCommand({ name: "test", subCommands: { sub }, defaultSubCommand: "sub" });

    await runMain(cmd, { onUnknownSubcommand });

    expect(subFn).not.toHaveBeenCalled();
    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: [],
      name: "plugin-name",
      args: ["--flag"],
      precedingArgs: [],
    });
    expect(exitSpy).toHaveBeenCalledWith(3);
  });

  it("still routes an explicitly-named, non-default subcommand normally", async () => {
    using _argv = useArgv(["node", "test", "sub"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const subFn = vi.fn();
    const sub = defineCommand({ name: "sub", run: subFn });
    const cmd = defineCommand({ name: "test", subCommands: { sub }, defaultSubCommand: "sub" });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(subFn).toHaveBeenCalled();
  });

  it("validates the root command's defaultSubCommand before plugin dispatch can bypass it", async () => {
    // Plugin dispatch below can `process.exit` before `runCommandInternal`
    // (and its own `validateDefaultSubCommand` call) ever runs for the root,
    // so a broken root config must be caught here instead.
    using _argv = useArgv(["node", "test", "plugin-name"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const sub = defineCommand({ name: "sub", run: () => {} });
    const broken = {
      name: "test",
      subCommands: { sub },
      defaultSubCommand: "other",
    } as unknown as AnyCommand;

    await expect(runMain(broken, { onUnknownSubcommand })).rejects.toThrow(
      /defaultSubCommand "other"/,
    );
    expect(onUnknownSubcommand).not.toHaveBeenCalled();
  });

  // Mirrors the real-world motivating case (tailor-inc/platform-planning#1817):
  // a bare invocation of a nested command group falls back to a runnable
  // subcommand, while an unrecognized name under that same group still
  // reaches CLI plugin dispatch instead of being shadowed by the fallback.
  it("routes a bare nested invocation to defaultSubCommand instead of nested plugin dispatch", async () => {
    using _argv = useArgv(["node", "cli", "group"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn();
    const subFn = vi.fn();
    const sub = defineCommand({ name: "sub", run: subFn });
    const group = defineCommand({
      name: "group",
      subCommands: { sub },
      defaultSubCommand: "sub",
    });
    const cmd = defineCommand({ name: "cli", subCommands: { group } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(onUnknownSubcommand).not.toHaveBeenCalled();
    expect(subFn).toHaveBeenCalled();
    const args = subFn.mock.calls[0]?.[0];
    expect(args.$invocation).toEqual({ name: "sub" });
  });

  it("still dispatches an explicit unknown name nested under a defaultSubCommand group", async () => {
    using _argv = useArgv(["node", "cli", "group", "plugin-name"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    const onUnknownSubcommand = vi.fn().mockReturnValue(0);
    const subFn = vi.fn();
    const sub = defineCommand({ name: "sub", run: subFn });
    const group = defineCommand({
      name: "group",
      subCommands: { sub },
      defaultSubCommand: "sub",
    });
    const cmd = defineCommand({ name: "cli", subCommands: { group } });

    await runMain(cmd, { onUnknownSubcommand });

    expect(subFn).not.toHaveBeenCalled();
    expect(onUnknownSubcommand).toHaveBeenCalledWith({
      commandPath: ["group"],
      name: "plugin-name",
      args: [],
      precedingArgs: [],
    });
    expect(exitSpy).toHaveBeenCalledWith(0);
  });
});

describe("Redundant positionals", () => {
  describe("command with subcommands", () => {
    it("should reject an unrecognized bare token as unknown subcommand when command also has run", async () => {
      const runFn = vi.fn();
      const subRunFn = vi.fn();

      const subCmd = defineCommand({ name: "sub", run: subRunFn });

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({
          verbose: z.boolean().default(false),
        }),
        subCommands: { sub: subCmd },
        run: runFn,
      });

      const result = await runCommand(cmd, ["unknown-token", "--verbose"]);

      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
      expect(runFn).not.toHaveBeenCalled();
      expect(subRunFn).not.toHaveBeenCalled();
      if (!result.success) {
        expect(result.error.message).toContain("Unknown subcommand");
        expect(result.error.message).toContain("unknown-token");
      }
    });

    it("should show help for run-less command when all positionals are consumed by an array field", async () => {
      using consoleSpy = spyOnConsoleLog();
      const subCmd = defineCommand({ name: "sub", run: () => {} });

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ files: arg(z.array(z.string()), { positional: true }) }),
        subCommands: { sub: subCmd },
        // no run — routing-only command
      });

      // file1 and file2 are consumed by the array positional; they should NOT
      // be misclassified as unknown-subcommand attempts.
      const result = await runCommand(cmd, ["file1", "file2"]);

      expect(result.success).toBe(true);
      expect(consoleSpy).toHaveBeenCalled(); // help was displayed
    });

    it("should warn (not show help) when a rest token is unconsumed in a run-less routing command", async () => {
      using consoleSpy = spyOnConsoleLog();
      using warnSpy = spyOnConsoleWarn();
      const subCmd = defineCommand({ name: "sub", run: () => {} });

      const cmd = defineCommand({
        name: "cmd",
        subCommands: { sub: subCmd },
        // no run — routing-only command
      });

      // "stray" after -- is unconsumed. The routing command must NOT silently
      // show help but must surface the token via the strip-mode warning path.
      const result = await runCommand(cmd, ["--", "stray"]);

      expect(consoleSpy).not.toHaveBeenCalled(); // help was NOT displayed
      expect(warnSpy).toHaveBeenCalled(); // strip-mode warning was emitted
      expect(result.success).toBe(true); // strip mode continues
    });

    it("should reject an unrecognized bare token as unknown subcommand when command has no run", async () => {
      const subRunFn = vi.fn();
      const subCmd = defineCommand({ name: "sub", run: subRunFn });

      const cmd = defineCommand({
        name: "cmd",
        subCommands: { sub: subCmd },
        // no run — routing-only command
      });

      const result = await runCommand(cmd, ["unknown-token"]);

      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
      expect(subRunFn).not.toHaveBeenCalled();
      if (!result.success) {
        expect(result.error.message).toContain("Unknown subcommand");
        expect(result.error.message).toContain("unknown-token");
      }
    });

    it("should not misclassify a token after -- as an unknown subcommand", async () => {
      using _consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();
      const subCmd = defineCommand({ name: "sub", run: () => {} });

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ verbose: z.boolean().default(false) }),
        subCommands: { sub: subCmd },
        run: runFn,
      });

      // "stray" after -- is an explicit positional, not a subcommand attempt.
      // strip mode: warns and continues — the command must succeed and run.
      const result = await runCommand(cmd, ["--", "stray"]);

      expect(result.success).toBe(true);
      expect(runFn).toHaveBeenCalled();
    });

    it("should not report 'unknown subcommand' for a known subcommand name appearing after consumed positionals", async () => {
      using warnSpy = spyOnConsoleWarn();
      const runFn = vi.fn();
      const subCmd = defineCommand({ name: "sub", run: () => {} });

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ target: arg(z.string(), { positional: true }) }),
        subCommands: { sub: subCmd },
        run: runFn,
      });

      // "file.txt" is consumed by `target`; "sub" is an extra positional that
      // happens to share a name with a known subcommand.
      // strip mode: should warn about it, NOT produce "Unknown subcommand: sub"
      const result = await runCommand(cmd, ["file.txt", "sub"]);

      expect(result.success).toBe(true);
      expect(runFn).toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalled();
      if (result.success === false) {
        expect(result.error.message).not.toContain("Unknown subcommand");
      }
    });

    it("should suggest a similar subcommand name when the token is a close typo", async () => {
      const subCmd = defineCommand({ name: "deploy", run: () => {} });
      const cmd = defineCommand({
        name: "cmd",
        subCommands: { deploy: subCmd },
        run: () => {},
      });

      const result = await runCommand(cmd, ["depoy"]); // typo of "deploy"

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.message).toContain("deploy");
      }
    });
  });

  describe("command without subcommands", () => {
    it("should warn about unexpected positional with default z.object (strip mode)", async () => {
      using consoleSpy = spyOnConsoleWarn();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({
          verbose: z.boolean().default(false),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["stray-token"]);

      expect(consoleSpy).toHaveBeenCalled();
      const output = consoleSpy.mock.calls[0]?.[0] ?? "";
      expect(output).toContain("Warning");
      expect(output).toContain("stray-token");
      expect(runFn).toHaveBeenCalled();
      expect(result.success).toBe(true);
    });

    it("should error on unexpected positional with z.object().strict() (strict mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z
          .object({
            verbose: z.boolean().default(false),
          })
          .strict(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["stray-token"]);

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
      if (!result.success) {
        expect(result.error.message).toContain("stray-token");
      }
    });

    it("should not suggest a positional's name when it is passed as an unknown long option", async () => {
      using consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({
          name: arg(z.string().optional(), { positional: true }),
        }),
        run: () => {},
      });

      await runCommand(cmd, ["--name=dev"]);

      const output = consoleSpy.mock.calls.map((call: unknown[]) => String(call[0])).join("\n");
      expect(output).toContain("Unknown option");
      expect(output).not.toContain("--name");
    });

    it("should report that a union's arguments match none of its options", async () => {
      using _warn = spyOnConsoleWarn();
      using _error = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "sync",
        args: z.union([
          z.object({ source: arg(z.string(), { positional: true }), force: arg(z.boolean()) }),
          z.object({ source: arg(z.string()), dryRun: arg(z.boolean()) }),
        ]),
        run: runFn,
      });

      const labelCmd = defineCommand({
        name: "sync",
        args: z.union([
          z.object({
            source: arg(z.string(), { positional: true }),
            force: arg(z.boolean()),
            label: arg(z.string().optional()),
          }),
          z.object({ source: arg(z.string()), dryRun: arg(z.boolean()) }),
        ]),
        run: runFn,
      });

      const results = [
        await runCommand(cmd, ["s3://bucket", "--dry-run"]),
        await runCommand(cmd, ["--force"]),
        await runCommand(cmd, ["--source", "--dry-run"]),
        await runCommand(labelCmd, ["s3://bucket", "--force", "--label"]),
      ];

      expect(runFn).not.toHaveBeenCalled();
      expect(results.map((r) => (r.success ? "ok" : r.error.message))).toEqual([
        "Arguments match none of the accepted forms. See --help for the accepted forms.",
        "Arguments match none of the accepted forms. See --help for the accepted forms.",
        "Arguments match none of the accepted forms. See --help for the accepted forms.",
        "Arguments match none of the accepted forms. See --help for the accepted forms.",
      ]);
    });

    it("should select the union option whose z.literal(true) flag is given without a value", async () => {
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "login",
        args: z.xor([
          z.strictObject({ profile: arg(z.string().optional()) }),
          z.strictObject({
            "machine-user": arg(z.literal(true)),
            "client-id": arg(z.string()),
          }),
        ]),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--machine-user", "--client-id", "x"]);

      expect(result.success).toBe(true);
      expect(runFn).toHaveBeenCalledWith(
        expect.objectContaining({ "machine-user": true, "client-id": "x" }),
      );
    });

    it("should accept --flag=false for a z.literal(false) argument", async () => {
      const cmd = defineCommand({
        name: "c",
        args: z.object({ flag: arg(z.literal(false)) }),
        run: (args) => args.flag,
      });

      const result = await runCommand(cmd, ["--flag=false"]);

      expect(result).toMatchObject({ success: true, result: false });
    });

    it("should read argv with the variant a boolean discriminator selects", async () => {
      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("dryRun", [
          z.object({ dryRun: z.literal(true), target: arg(z.string(), { positional: true }) }),
          z.object({ dryRun: z.literal(false), target: arg(z.string()) }),
        ]),
        run: (args) => args.target,
      });

      const result = await runCommand(cmd, ["--dry-run=false", "--target", "v1"]);

      expect(result).toMatchObject({ success: true, result: "v1" });
    });

    it("should leave a missing discriminator to schema validation, even when a variant declares the string undefined", async () => {
      using _error = spyOnConsoleError();
      const cmd = defineCommand({
        name: "c",
        args: z.discriminatedUnion("mode", [
          z.object({ mode: z.literal("a"), name: arg(z.string()) }),
          z.object({ mode: z.literal("undefined"), name: arg(z.string()) }),
        ]),
        run: () => {},
      });

      const result = await runCommand(cmd, ["--name", "x"]);

      expect(result.success).toBe(false);
      expect(result.success ? "" : result.error.message).not.toContain(
        "Arguments match none of the accepted forms",
      );
    });

    it("should error on a positional token for an argument the selected variant defines as an option", async () => {
      using _warn = spyOnConsoleWarn();
      using _error = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({ action: z.literal("deploy"), target: arg(z.string(), { positional: true }) }),
          z.object({ action: z.literal("rollback"), target: arg(z.string()) }),
        ]),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--action", "rollback", "v1"]);

      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
    });

    it("should report that a union's arguments match none of its options instead of running the default subcommand", async () => {
      using _warn = spyOnConsoleWarn();
      using _error = spyOnConsoleError();
      const childRun = vi.fn();

      const cmd = defineCommand({
        name: "sync",
        args: z.union([
          z.object({ source: arg(z.string().optional()), force: arg(z.boolean().optional()) }),
          z.object({ source: arg(z.string().optional()), dryRun: arg(z.boolean().optional()) }),
        ]),
        subCommands: { status: defineCommand({ name: "status", run: childRun }) },
        defaultSubCommand: "status",
      });

      const result = await runCommand(cmd, ["--source"]);

      expect(childRun).not.toHaveBeenCalled();
      expect(result.success ? "ok" : result.error.message).toBe(
        "Arguments match none of the accepted forms. See --help for the accepted forms.",
      );
    });

    it("should report that the arguments match no variant when the discriminator is given in another variant's role", async () => {
      using _warn = spyOnConsoleWarn();
      using _error = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({ action: z.literal("deploy"), target: arg(z.string(), { positional: true }) }),
          z.object({
            action: arg(z.literal("rollback"), { positional: true }),
            target: arg(z.string()),
          }),
        ]),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--action", "rollback", "v1"]);

      expect(runFn).not.toHaveBeenCalled();
      expect(result.success ? "ok" : result.error.message).toBe(
        "Arguments match none of the accepted forms. See --help for the accepted forms.",
      );
    });

    it("should keep the validator's error for a discriminator value no variant declares", async () => {
      using _warn = spyOnConsoleWarn();
      using _error = spyOnConsoleError();

      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({ action: z.literal("deploy"), target: arg(z.string(), { positional: true }) }),
          z.object({
            action: arg(z.literal("rollback"), { positional: true }),
            target: arg(z.string()),
          }),
        ]),
        run: () => {},
      });

      const result = await runCommand(cmd, ["--action", "typo", "v1"]);

      expect(result.success ? "ok" : result.error.message).not.toContain("match none");
    });

    it("should not suggest a long option that the selected union variant rejects", async () => {
      using consoleSpy = spyOnConsoleError();

      const cmd = defineCommand({
        name: "release",
        args: z.discriminatedUnion("action", [
          z.object({
            action: z.literal("rollback"),
            target: arg(z.string(), { positional: { named: true } }),
          }),
          z.object({
            action: z.literal("deploy"),
            target: arg(z.string(), { positional: true }),
          }),
        ]),
        run: () => {},
      });

      await runCommand(cmd, ["--action", "deploy", "--target=prod"]);

      const output = consoleSpy.mock.calls.map((call: unknown[]) => String(call[0])).join("\n");
      expect(output).toContain("Unknown option");
      expect(output).not.toContain("--target");
    });

    it("should let a prompt resolver fill a required field of the only union option the argv fits", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.union([
          z.object({ name: arg(z.string()), token: arg(z.string()) }),
          z.object({ file: arg(z.string(), { positional: true }) }),
        ]),
        run: runFn,
      });
      const prompt = vi.fn().mockResolvedValue({ token: "t" });

      const result = await runCommand(cmd, ["--name", "x"], { prompt });

      expect(result.success).toBe(true);
      expect(runFn.mock.calls[0]?.[0]).toMatchObject({ name: "x", token: "t" });
    });

    it("should reject argv that fits several union options once required fields are left to the prompt resolver", async () => {
      const runFn = vi.fn();
      const cmd = defineCommand({
        name: "cmd",
        args: z.union([z.object({ alpha: arg(z.string()) }), z.object({ beta: arg(z.string()) })]),
        run: runFn,
      });
      const prompt = vi.fn().mockResolvedValue({ alpha: "a" });

      const result = await runCommand(cmd, [], { prompt });

      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.message).toContain("match none of the accepted forms");
      }
    });

    it("should error on a positional token left over after a named positional is given as a long option", async () => {
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z
          .object({
            name: arg(z.string(), { positional: { named: true } }),
          })
          .strict(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--name", "dev", "stray-token"]);

      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.message).toContain("stray-token");
      }
    });

    it("should silently ignore unexpected positional with z.looseObject (passthrough mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z.looseObject({
          verbose: z.boolean().default(false),
        }),
        run: runFn,
      });

      const result = await runCommand(cmd, ["stray-token"]);

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).toHaveBeenCalled();
      expect(result.success).toBe(true);
    });

    it("should error on a token after -- that is not consumed by any positional field (strict mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z.object({ verbose: z.boolean().default(false) }).strict(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["--", "stray-token"]);

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
      if (!result.success) {
        expect(result.error.message).toContain("stray-token");
      }
    });

    it("should not error when all positionals are consumed by positional fields", async () => {
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z
          .object({
            target: arg(z.string(), { positional: true }),
          })
          .strict(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["value"]);

      expect(runFn).toHaveBeenCalledWith({ target: "value" });
      expect(result.success).toBe(true);
    });

    it("should error on extra positionals beyond positional field count (strict mode)", async () => {
      using consoleSpy = spyOnConsoleError();
      const runFn = vi.fn();

      const cmd = defineCommand({
        name: "cmd",
        args: z
          .object({
            target: arg(z.string(), { positional: true }),
          })
          .strict(),
        run: runFn,
      });

      const result = await runCommand(cmd, ["value", "extra-token"]);

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(runFn).not.toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.exitCode).toBe(2);
      if (!result.success) {
        expect(result.error.message).toContain("extra-token");
      }
    });
  });
});

describe("runMain runMainHook", () => {
  it("invokes the hook once with the parsed argv before any command execution", async () => {
    using _argv = useArgv(["node", "test", "--flag", "value"]);
    using _exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const hook = vi.fn();

    const cmd = defineCommand({ name: "test", run: () => {} });
    cmd.runMainHook = hook;

    await runMain(cmd);

    expect(hook).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledWith(["--flag", "value"]);
  });

  it("swallows hook errors so a misbehaving hook never blocks the CLI", async () => {
    using _argv = useArgv(["node", "test"]);
    using exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const runFn = vi.fn();

    const cmd = defineCommand({ name: "test", run: runFn });
    cmd.runMainHook = () => {
      throw new Error("hook blew up");
    };

    await runMain(cmd);

    // The user command must still run despite the hook throwing.
    expect(runFn).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(0);
  });
});
