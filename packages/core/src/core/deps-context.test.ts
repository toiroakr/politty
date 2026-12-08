import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import { lazy } from "../lazy.js";
import type { AnyCommand, Deps, DepsOf, MainOptions, RunCommandOptions } from "../types.js";
import { arg } from "./arg-registry.js";
import {
  type BoundDefineCommandFn,
  type CreateDefineCommandFn,
  createDefineCommand,
  defineCommand,
} from "./command.js";
import { runCommand, runMain } from "./runner.js";

type Clock = { now: () => number };

const clock: Clock = { now: () => 1 };

const defineApp = createDefineCommand<{ verbose?: boolean }, Clock>();

describe("$deps", () => {
  it("passes the deps given to runCommand to run as a non-enumerable key", async () => {
    const runFn = vi.fn();
    const cmd = defineCommand({
      name: "cli",
      args: z.object({ name: arg(z.string()) }),
      run: runFn,
    });

    await runCommand(cmd, ["--name", "Alice"], { deps: clock });

    expect(runFn.mock.calls[0]?.[0].$deps).toBe(clock);
    expect(Object.keys(runFn.mock.calls[0]?.[0])).toEqual(["name"]);
  });

  it("passes the deps to run, setup and cleanup of a command without an args schema", async () => {
    const runFn = vi.fn();
    const setup = vi.fn();
    const cleanup = vi.fn();

    await runCommand(defineCommand({ name: "cli", setup, cleanup, run: runFn }), [], {
      deps: clock,
    });

    expect(runFn.mock.calls[0]?.[0].$deps).toBe(clock);
    expect(setup.mock.calls[0]?.[0].args.$deps).toBe(clock);
    expect(cleanup.mock.calls[0]?.[0].args.$deps).toBe(clock);
  });

  it("passes the deps to run of a subcommand", async () => {
    const runFn = vi.fn();
    const cli = defineCommand({
      name: "cli",
      subCommands: { build: defineCommand({ name: "build", run: runFn }) },
    });

    await runCommand(cli, ["build"], { deps: clock });

    expect(runFn.mock.calls[0]?.[0].$deps).toBe(clock);
  });

  it("passes the deps to run of a default subcommand", async () => {
    const runFn = vi.fn();
    const cli = defineCommand({
      name: "cli",
      subCommands: { build: defineCommand({ name: "build", run: runFn }) },
      defaultSubCommand: "build",
    });

    await runCommand(cli, [], { deps: clock });

    expect(runFn.mock.calls[0]?.[0].$deps).toBe(clock);
  });

  it("passes the deps to a global effect", async () => {
    const effect = vi.fn();
    const globalArgs = z.object({ verbose: arg(z.boolean().default(false), { effect }) });
    const cmd = defineCommand({
      name: "cli",
      args: z.object({ name: arg(z.string()) }),
      run: () => {},
    });

    await runCommand(cmd, ["--verbose", "--name", "Alice"], { globalArgs, deps: clock });

    expect(effect.mock.calls[0]?.[1].args.$deps).toBe(clock);
  });
});

describe("$deps types", () => {
  it("types args.$deps with the deps type bound by createDefineCommand", () => {
    const build = defineApp({
      name: "build",
      requiredPackages: [
        {
          name: "esbuild",
          when: (args) => {
            expectTypeOf(args.$deps).toEqualTypeOf<Clock | undefined>();
            return true;
          },
        },
      ],
      setup: ({ args }) => {
        expectTypeOf(args.$deps).toEqualTypeOf<Clock | undefined>();
      },
      run: (args) => {
        expectTypeOf(args.$deps).toEqualTypeOf<Clock | undefined>();
      },
      cleanup: ({ args }) => {
        expectTypeOf(args.$deps).toEqualTypeOf<Clock | undefined>();
      },
    });
    const cli = defineApp({
      name: "cli",
      subCommands: { build },
      setup: ({ args }) => {
        expectTypeOf(args.$deps).toEqualTypeOf<Clock | undefined>();
      },
    });
    expectTypeOf<DepsOf<typeof build>>().toEqualTypeOf<Clock>();
    expectTypeOf<DepsOf<typeof cli>>().toEqualTypeOf<Clock>();
  });

  it("types args.$deps with the Deps interface where no deps type is bound", () => {
    const run = defineCommand({
      name: "run",
      args: z.object({ name: arg(z.string()) }),
      run: (args) => {
        expectTypeOf(args.$deps).toEqualTypeOf<Deps | undefined>();
      },
    });
    const cli = defineCommand({
      name: "cli",
      subCommands: { run },
      setup: ({ args }) => {
        expectTypeOf(args.$deps).toEqualTypeOf<Deps | undefined>();
      },
    });
    expectTypeOf<DepsOf<typeof run>>().toEqualTypeOf<Deps>();
    expectTypeOf<DepsOf<typeof cli>>().toEqualTypeOf<Deps>();

    const create: CreateDefineCommandFn = createDefineCommand;
    const bound: BoundDefineCommandFn<{ verbose?: boolean }> = createDefineCommand<{
      verbose?: boolean;
    }>();
    const factories = {
      createDefineCommand: createDefineCommand<{ verbose?: boolean }>(),
      CreateDefineCommandFn: create<{ verbose?: boolean }>(),
      BoundDefineCommandFn: bound,
    };
    factories.createDefineCommand({
      name: "cli",
      run: (args) => expectTypeOf(args.$deps).toEqualTypeOf<Deps | undefined>(),
    });
    factories.CreateDefineCommandFn({
      name: "cli",
      run: (args) => expectTypeOf(args.$deps).toEqualTypeOf<Deps | undefined>(),
    });
    factories.BoundDefineCommandFn({
      name: "cli",
      run: (args) => expectTypeOf(args.$deps).toEqualTypeOf<Deps | undefined>(),
    });
  });

  it("accepts undefined wherever deps or $deps is optional", () => {
    const cmd = defineApp({
      name: "cli",
      args: z.object({ name: arg(z.string()) }),
      run: () => {},
    });
    const runOptions: RunCommandOptions<Clock> = { deps: undefined };
    const mainOptions: MainOptions<Clock> = { deps: undefined };
    const typeOnly = () => cmd.run({ name: "Alice", $deps: undefined });
    expectTypeOf(runOptions).toBeObject();
    expectTypeOf(mainOptions).toBeObject();
    expectTypeOf(typeOnly).toBeFunction();
  });

  it("checks the deps given to runCommand against the deps type of the command", () => {
    const cmd = defineApp({ name: "cli", run: () => {} });
    const typeOnly = () => {
      void runCommand(cmd, [], { deps: clock });
      // @ts-expect-error -- `now` must return a number
      void runCommand(cmd, [], { deps: { now: () => "1" } });
    };
    expectTypeOf(typeOnly).toBeFunction();
  });

  it("checks the deps given to runMain against the deps type of the root command", () => {
    const root = defineApp({
      name: "cli",
      subCommands: { build: defineApp({ name: "build", run: () => {} }) },
    });
    const typeOnly = () => {
      void runMain(root, { deps: clock });
      // @ts-expect-error -- `now` must return a number
      void runMain(root, { deps: { now: () => "1" } });
    };
    expectTypeOf(typeOnly).toBeFunction();
  });

  it("leaves deps unchecked when the command type is not known", () => {
    expectTypeOf<DepsOf<AnyCommand>>().toBeUnknown();
    expectTypeOf<DepsOf<any>>().toBeUnknown();
    const cmd = defineApp({ name: "cli", run: () => {} });
    const typeOnly = () => runCommand<number>(cmd, [], { deps: { now: () => "1" } });
    expectTypeOf(typeOnly).toBeFunction();
  });

  it("keeps generic wrappers that pass the option types through compiling", () => {
    const wrapCommand = <C extends AnyCommand>(
      command: C,
      argv: string[],
      options: RunCommandOptions,
    ) => runCommand(command, argv, options);
    const wrapMain = <C extends AnyCommand>(command: C, options: MainOptions) =>
      runMain(command, options);
    const shared: RunCommandOptions = { debug: true };
    const typeOnly = () => {
      void runCommand(defineApp({ name: "cli", run: () => {} }), [], shared);
    };
    expectTypeOf(wrapCommand).toBeFunction();
    expectTypeOf(wrapMain).toBeFunction();
    expectTypeOf(typeOnly).toBeFunction();
  });
});

describe("subcommand $deps types", () => {
  type Fs = { read: () => string };
  const defineFs = createDefineCommand<{ verbose?: boolean }, Fs>();
  const defineBoth = createDefineCommand<{ verbose?: boolean }, Clock & Fs>();
  const clockChild = defineApp({ name: "clock", run: () => {} });
  const fsChild = defineFs({ name: "fs", run: () => {} });
  const plainChild = defineCommand({ name: "plain", run: () => {} });

  it("accepts subcommands whose deps type the parent provides", () => {
    expect(defineApp({ name: "same", subCommands: { clockChild } }).name).toBe("same");
    expect(defineApp({ name: "plain-child", subCommands: { plainChild } }).name).toBe(
      "plain-child",
    );
    expect(defineBoth({ name: "superset", subCommands: { clockChild, fsChild } }).name).toBe(
      "superset",
    );
    expect(defineCommand({ name: "plain-plain", subCommands: { plainChild } }).name).toBe(
      "plain-plain",
    );
    expect(
      defineApp({
        name: "lazy",
        subCommands: {
          loaded: async () => clockChild,
          described: lazy(clockChild, async () => clockChild),
        },
      }).name,
    ).toBe("lazy");
  });

  it("rejects a subcommand that needs deps the parent does not provide", () => {
    // @ts-expect-error -- the parent declares no Clock, so a command that needs one gets undefined
    defineCommand({ name: "plain-parent", subCommands: { clockChild } });
    // @ts-expect-error -- the parent provides Clock, not Fs
    defineApp({ name: "other-deps", subCommands: { fsChild } });
    // @ts-expect-error -- the same check applies to a command loaded later
    defineApp({ name: "lazy-other", subCommands: { fs: async () => fsChild } });
    // @ts-expect-error -- and to the metadata a lazy command carries
    defineApp({ name: "described-other", subCommands: { fs: lazy(fsChild, async () => fsChild) } });
  });

  it("checks the command a lazy() loader returns, not only its metadata", () => {
    // @ts-expect-error -- the metadata needs only Clock, but the loader returns fsChild, which needs Fs
    defineApp({ name: "lazy-loader", subCommands: { fs: lazy(clockChild, async () => fsChild) } });
    // @ts-expect-error -- a plain metadata command does not hide what the loader returns
    defineApp({ name: "lazy-plain", subCommands: { fs: lazy(plainChild, async () => fsChild) } });
    expect(
      defineApp({
        name: "lazy-ok",
        subCommands: { clock: lazy(clockChild, async () => clockChild) },
      }).name,
    ).toBe("lazy-ok");
    expect(
      defineBoth({
        name: "lazy-both",
        subCommands: { fs: lazy(fsChild, async () => fsChild) },
      }).name,
    ).toBe("lazy-both");
  });

  it("checks each command a lazy() loader can return", () => {
    const pick = (clock: boolean) => async () => (clock ? clockChild : fsChild);
    // @ts-expect-error -- the loader may return fsChild, whose Fs the parent does not provide
    defineApp({ name: "lazy-either", subCommands: { either: lazy(clockChild, pick(true)) } });
    expect(
      defineBoth({ name: "lazy-either-ok", subCommands: { either: lazy(clockChild, pick(true)) } })
        .name,
    ).toBe("lazy-either-ok");
  });

  it("checks every command a lazy loader can return, not the union of their deps", () => {
    const pick = (clock: boolean) => async () => (clock ? clockChild : fsChild);
    // @ts-expect-error -- the loader may return fsChild, whose Fs the parent does not provide
    defineApp({ name: "either", subCommands: { either: pick(true) } });
    expect(defineBoth({ name: "either-ok", subCommands: { either: pick(true) } }).name).toBe(
      "either-ok",
    );
  });

  it("accepts a parent and a child that share an optional deps type", () => {
    const defineOptional = createDefineCommand<{}, Clock | undefined>();
    const child = defineOptional({ name: "child", run: () => {} });
    expect(defineOptional({ name: "parent", subCommands: { child } }).name).toBe("parent");
  });

  it("keeps the deps type of the root command for runMain and runCommand", () => {
    const cli = defineBoth({ name: "cli", subCommands: { clockChild, fsChild } });
    expectTypeOf<DepsOf<typeof cli>>().toEqualTypeOf<Clock & Fs>();
  });
});
