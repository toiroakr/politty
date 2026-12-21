import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { spyOnConsoleError, spyOnConsoleLog } from "../../../../tests/utils/console.js";
import { arg } from "./arg-registry.js";
import { defineCommand } from "./command.js";
import { runCommand } from "./runner.js";

describe("a value option given no value", () => {
  const run = vi.fn();
  const command = defineCommand({
    name: "prune",
    args: z.object({
      limit: arg(z.coerce.number().int().default(10), { alias: "l" }),
      ids: arg(z.array(z.coerce.number()).optional()),
      name: arg(z.string().optional()),
      label: arg(z.coerce.string().optional()),
      yes: arg(z.boolean().default(false)),
    }),
    run,
  });

  beforeEach(() => {
    run.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const refused = async (argv: string[]) => {
    using _error = spyOnConsoleError();
    using _log = spyOnConsoleLog();
    const result = await runCommand(command, argv);
    expect(run).not.toHaveBeenCalled();
    return result;
  };

  it.each([
    [["--limit"], "--limit"],
    [["--limit", "--yes"], "--limit"],
    [["-l"], "--limit"],
    [["--name"], "--name"],
    [["--label"], "--label"],
  ])("refuses %j and names %s", async (argv, option) => {
    const result = await refused(argv);

    expect(result).toMatchObject({ success: false, exitCode: 2 });
    expect(result.success === false && result.error.message).toBe(
      `Option ${option} requires a value.`,
    );
  });

  it("refuses an empty value for a number", async () => {
    for (const argv of [
      ["--limit="],
      ["-l="],
      ["--limit", ""],
      ["--limit= "],
      ["--limit", " "],
      ["--limit=\t"],
    ]) {
      const result = await refused(argv);

      expect(result).toMatchObject({ success: false, exitCode: 2 });
      expect(result.success === false && result.error.message).toMatch(/^Option --\w+ /);
    }
  });

  it("still takes an empty value for a string", async () => {
    await runCommand(command, ["--name="]);

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ name: "" }));
  });

  it("reads a later value over an earlier valueless one", async () => {
    const result = await runCommand(command, ["--limit", "--limit", "5"]);

    expect(result.success).toBe(true);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ limit: 5 }));
  });

  it("is not refused when the option is given a value", async () => {
    await runCommand(command, ["--limit", "5", "--ids", "1", "--ids=2", "--name", "x"]);

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ limit: 5, ids: [1, 2], name: "x" }));
  });

  it("lets help win over the refusal", async () => {
    using _log = spyOnConsoleLog();
    const result = await runCommand(command, ["--limit", "--help"]);

    expect(result.success).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it("leaves an option read from its environment variable alone", async () => {
    vi.stubEnv("PRUNE_LIMIT", "7");
    const withEnv = defineCommand({
      name: "prune",
      args: z.object({ limit: arg(z.coerce.number().default(10), { env: "PRUNE_LIMIT" }) }),
      run,
    });

    await runCommand(withEnv, []);

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ limit: 7 }));
  });

  describe("in a union", () => {
    const union = (a: z.ZodObject, b: z.ZodObject) =>
      defineCommand({ name: "u", args: z.union([a, b]), run });

    it("takes an empty value that another option reads as a string", async () => {
      const cmd = union(
        z.object({ limit: arg(z.coerce.number().positive()) }),
        z.object({ limit: arg(z.string()) }),
      );

      const result = await runCommand(cmd, ["--limit="]);

      expect(result.success).toBe(true);
      expect(run).toHaveBeenCalledWith({ limit: "" });
    });

    it("still refuses an empty value when every option reads a number", async () => {
      const cmd = union(
        z.object({ limit: arg(z.coerce.number()) }),
        z.object({ limit: arg(z.coerce.number().positive()), extra: arg(z.string()) }),
      );
      using _error = spyOnConsoleError();

      const result = await runCommand(cmd, ["--limit="]);

      expect(result).toMatchObject({ success: false, exitCode: 2 });
      expect(run).not.toHaveBeenCalled();
    });

    it("refuses a missing value when no option reads a boolean", async () => {
      const cmd = union(
        z.object({ limit: arg(z.coerce.number()) }),
        z.object({ limit: arg(z.string()) }),
      );
      using _error = spyOnConsoleError();

      const result = await runCommand(cmd, ["--limit"]);

      expect(result).toMatchObject({ success: false, exitCode: 2 });
      expect(run).not.toHaveBeenCalled();
    });

    it("still passes a missing value to an option that reads a boolean", async () => {
      const cmd = union(
        z.object({ limit: arg(z.coerce.number()) }),
        z.object({ limit: arg(z.literal(true)) }),
      );

      const result = await runCommand(cmd, ["--limit"]);

      expect(result.success).toBe(true);
    });
  });

  describe("where `true` is a value the schema accepts", () => {
    it.each([
      ["z.literal(true)", z.literal(true)],
      ["a union with a boolean", z.union([z.boolean(), z.string()])],
      ["z.any()", z.any()],
    ])("still passes %s", async (_label, schema) => {
      const cmd = defineCommand({
        name: "color",
        args: z.object({ color: arg(schema as z.ZodType) }),
        run,
      });

      const result = await runCommand(cmd, ["--color"]);

      expect(result.success).toBe(true);
      expect(run).toHaveBeenCalledWith(expect.objectContaining({ color: true }));
    });
  });
});
