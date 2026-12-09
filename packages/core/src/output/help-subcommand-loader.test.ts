import { describe, expect, it, vi } from "vitest";
import { defineCommand } from "../core/command.js";
import type { AnyCommand } from "../types.js";
import { loadSubCommandsForHelp } from "./help-subcommand-loader.js";

describe("loadSubCommandsForHelp", () => {
  it("stops when a loader returns a command that contains the loader again", async () => {
    const loop: AnyCommand = defineCommand({ name: "loop", subCommands: {} });
    // Throws past a bound so a regression fails the count below instead of recursing forever
    const load = vi.fn(async () => {
      if (load.mock.calls.length > 20) throw new Error("loaded more than once");
      return loop;
    });
    (loop.subCommands as Record<string, unknown>).self = load;
    const root = defineCommand({ name: "cli", subCommands: { loop: load } });

    const loaded = await loadSubCommandsForHelp(root, "all");

    expect(load).toHaveBeenCalledTimes(1);
    expect(loaded.get(load)).toBe(loop);
  });

  it("stops when an eagerly defined command contains itself", async () => {
    const root: AnyCommand = defineCommand({ name: "cli", subCommands: {} });
    (root.subCommands as Record<string, unknown>).again = root;
    const loadChild = vi.fn(async () => defineCommand({ name: "child" }));
    (root.subCommands as Record<string, unknown>).child = loadChild;

    await loadSubCommandsForHelp(root, "all");

    expect(loadChild).toHaveBeenCalledTimes(1);
  });
});
