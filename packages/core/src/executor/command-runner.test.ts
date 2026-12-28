import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineCommand } from "../core/command.js";
import { runMain } from "../core/runner.js";
import type * as PackageRequirements from "../package-requirements.js";
import { loadRequiredPackages } from "../package-requirements.js";
import type { GracefulShutdownOptions, StopSignal } from "../types.js";
import { executeLifecycle } from "./command-runner.js";

vi.mock("../package-requirements.js", async (importOriginal) => {
  const actual = await importOriginal<typeof PackageRequirements>();
  return { ...actual, loadRequiredPackages: vi.fn(actual.loadRequiredPackages) };
});

/**
 * Task 7.2: Command lifecycle tests
 * - Execute setup → run → cleanup in sequence
 * - Support async run function
 * - Set appropriate exit code on error
 * - SIGINT/SIGTERM/SIGHUP cleanup
 */
describe("executeLifecycle", () => {
  it("should execute run function with validated args", async () => {
    const runFn = vi.fn().mockReturnValue("done");

    const cmd = defineCommand({
      name: "test",
      args: z.object({
        name: z.string(),
      }),
      run: runFn,
    });

    const result = await executeLifecycle(cmd, { name: "John" });

    expect(runFn).toHaveBeenCalledWith({ name: "John" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.result).toBe("done");
    }
  });

  it("should execute setup before run", async () => {
    const order: string[] = [];

    const cmd = defineCommand({
      name: "test",
      setup: () => {
        order.push("setup");
      },
      run: () => {
        order.push("run");
      },
    });

    await executeLifecycle(cmd, {});

    expect(order).toEqual(["setup", "run"]);
  });

  it("should execute cleanup after run", async () => {
    const order: string[] = [];

    const cmd = defineCommand({
      name: "test",
      run: () => {
        order.push("run");
      },
      cleanup: () => {
        order.push("cleanup");
      },
    });

    await executeLifecycle(cmd, {});

    expect(order).toEqual(["run", "cleanup"]);
  });

  it("should execute cleanup even if run throws", async () => {
    const cleanupFn = vi.fn();

    const cmd = defineCommand({
      name: "test",
      run: () => {
        throw new Error("Run error");
      },
      cleanup: cleanupFn,
    });

    const result = await executeLifecycle(cmd, {});

    expect(cleanupFn).toHaveBeenCalled();
    expect(result.exitCode).toBe(1);
  });

  it("should pass error to cleanup context", async () => {
    let capturedError: Error | undefined;

    const cmd = defineCommand({
      name: "test",
      run: () => {
        throw new Error("Test error");
      },
      cleanup: ({ error }) => {
        capturedError = error;
      },
    });

    await executeLifecycle(cmd, {});

    expect(capturedError).toBeInstanceOf(Error);
    expect(capturedError?.message).toBe("Test error");
  });

  it("should support async run function", async () => {
    const cmd = defineCommand({
      name: "test",
      run: async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return "async result";
      },
    });

    const result = await executeLifecycle(cmd, {});

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.result).toBe("async result");
    }
  });

  it("should support async setup and cleanup", async () => {
    const order: string[] = [];

    const cmd = defineCommand({
      name: "test",
      setup: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push("setup");
      },
      run: () => {
        order.push("run");
      },
      cleanup: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push("cleanup");
      },
    });

    await executeLifecycle(cmd, {});

    expect(order).toEqual(["setup", "run", "cleanup"]);
  });

  it("should return exit code 1 on error", async () => {
    const cmd = defineCommand({
      name: "test",
      run: () => {
        throw new Error("Failure");
      },
    });

    const result = await executeLifecycle(cmd, {});

    expect(result.exitCode).toBe(1);
  });

  it("should return exit code 0 on success", async () => {
    const cmd = defineCommand({
      name: "test",
      run: () => "success",
    });

    const result = await executeLifecycle(cmd, {});

    expect(result.exitCode).toBe(0);
  });

  it("should work with no run function", async () => {
    const cmd = defineCommand({
      name: "empty",
    });

    const result = await executeLifecycle(cmd, {});

    expect(result.exitCode).toBe(0);
  });
});

describe("executeLifecycle stop signals", () => {
  // A closed terminal leaves a deadline and listeners behind until the process exits
  let restore: () => void;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const targets = [
      [process, "SIGHUP"],
      [process.stdout, "error"],
      [process.stderr, "error"],
    ] as const;
    const before = targets.map(([target, event]) => target.listeners(event));
    // Only a terminal reports EIO, and the test worker writes to a pipe
    const ttys = [process.stdout, process.stderr].map(
      (stream) => [stream, Object.getOwnPropertyDescriptor(stream, "isTTY")] as const,
    );
    for (const [stream] of ttys) {
      Object.defineProperty(stream, "isTTY", { value: true, configurable: true });
    }
    restore = () => {
      for (const [stream, descriptor] of ttys) {
        if (descriptor) Object.defineProperty(stream, "isTTY", descriptor);
        else delete (stream as Partial<NodeJS.WriteStream>).isTTY;
      }
      targets.forEach(([target, event], i) => {
        for (const listener of target.listeners(event)) {
          if (!before[i]!.includes(listener)) target.off(event, listener as () => void);
        }
      });
    };
  });
  afterEach(() => {
    restore();
    vi.useRealTimers();
  });

  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  async function sendStopSignal(signal: StopSignal = "SIGINT"): Promise<void> {
    for (const listener of process.listeners(signal)) await listener(signal);
  }

  it("aborts args.$signal when a stop signal interrupts run", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    let signal: AbortSignal | undefined;
    const cmd = defineCommand({
      name: "test",
      run: async (args) => {
        signal = args.$signal;
        started.resolve();
        await finish.promise;
      },
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    await sendStopSignal();
    finish.resolve();
    await lifecycle;

    expect(signal?.aborted).toBe(true);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("does not run cleanup again when run settles after an interrupt", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    const cleanup = vi.fn();
    const cmd = defineCommand({
      name: "test",
      run: async () => {
        started.resolve();
        await finish.promise;
      },
      cleanup,
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    await sendStopSignal();
    finish.resolve();
    const result = await lifecycle;

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(cleanup.mock.calls[0]?.[0].error?.message).toBe("Process interrupted");
    expect(result.exitCode).toBe(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("does not start setup after an interrupt during package loading", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const loading = deferred();
    const finishLoading = deferred();
    vi.mocked(loadRequiredPackages).mockImplementationOnce(async () => {
      loading.resolve();
      await finishLoading.promise;
    });
    const setup = vi.fn();
    const cmd = defineCommand({
      name: "test",
      requiredPackages: [{ name: "some-package" }],
      setup,
      run: () => {},
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await loading.promise;
    await sendStopSignal();
    finishLoading.resolve();
    await lifecycle;

    expect(exit).toHaveBeenCalledWith(1);
    expect(setup).not.toHaveBeenCalled();
  });

  it.each<{
    gracefulShutdown: true | GracefulShutdownOptions;
    signals: StopSignal[];
    interrupted: boolean;
  }>([
    { gracefulShutdown: true, signals: ["SIGHUP", "SIGHUP"], interrupted: false },
    { gracefulShutdown: true, signals: ["SIGHUP", "SIGTERM"], interrupted: true },
    { gracefulShutdown: true, signals: ["SIGINT", "SIGTERM"], interrupted: true },
    { gracefulShutdown: true, signals: ["SIGINT", "SIGHUP"], interrupted: true },
    {
      gracefulShutdown: { interruptOn: ["SIGINT"] },
      signals: ["SIGINT", "SIGTERM", "SIGHUP"],
      interrupted: false,
    },
    {
      gracefulShutdown: { interruptOn: ["SIGINT"] },
      signals: ["SIGTERM", "SIGINT"],
      interrupted: true,
    },
    {
      gracefulShutdown: { interruptOn: ["SIGINT"] },
      signals: ["SIGINT", "SIGTERM", "SIGINT"],
      interrupted: true,
    },
  ])(
    "ends a run with gracefulShutdown $gracefulShutdown on $signals (interrupted: $interrupted)",
    async ({ gracefulShutdown, signals, interrupted }) => {
      using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      const started = deferred();
      const finish = deferred();
      let stopRequest: AbortSignal | undefined;
      const cmd = defineCommand({
        name: "test",
        gracefulShutdown,
        run: async (args) => {
          stopRequest = args.$signal;
          started.resolve();
          await finish.promise;
        },
      });

      const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
      await started.promise;
      for (const signal of signals) await sendStopSignal(signal);
      finish.resolve();
      const result = await lifecycle;

      expect(stopRequest?.aborted).toBe(true);
      expect(exit).toHaveBeenCalledTimes(interrupted ? 1 : 0);
      expect(result.exitCode).toBe(interrupted ? 1 : 0);
    },
  );

  it.each<{ gracefulShutdown: true | GracefulShutdownOptions }>([
    { gracefulShutdown: true },
    { gracefulShutdown: { interruptOn: ["SIGTERM"] } },
  ])("interrupts a command stopped before run starts with $gracefulShutdown", async (options) => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const setupStarted = deferred();
    const finishSetup = deferred();
    const run = vi.fn();
    const cmd = defineCommand({
      name: "test",
      ...options,
      setup: async () => {
        setupStarted.resolve();
        await finishSetup.promise;
      },
      run,
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await setupStarted.promise;
    await sendStopSignal();
    finishSetup.resolve();
    const result = await lifecycle;

    expect(exit).toHaveBeenCalledWith(1);
    expect(run).not.toHaveBeenCalled();
    expect(result.exitCode).toBe(1);
  });

  it("keeps a SIGHUP listener at every moment while handling SIGHUP", async () => {
    using _exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    const counts: number[] = [];
    const onRemove = (event: string | symbol) => {
      if (event === "SIGHUP") counts.push(process.listenerCount("SIGHUP"));
    };
    const cmd = defineCommand({
      name: "test",
      gracefulShutdown: true,
      run: async () => {
        started.resolve();
        await finish.promise;
      },
    });
    const othersBefore = process.listenerCount("SIGHUP");

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    process.on("removeListener", onRemove);
    await sendStopSignal("SIGHUP");
    process.off("removeListener", onRemove);
    finish.resolve();
    await lifecycle;

    expect(Math.min(...counts)).toBeGreaterThan(othersBefore);
  });

  function outputError(code: string): NodeJS.ErrnoException {
    return Object.assign(new Error(`write ${code}`), { code });
  }

  it.each(["stdout", "stderr"] as const)(
    "stops the command when %s fails with EIO before SIGHUP arrives",
    async (name) => {
      using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      const started = deferred();
      const finish = deferred();
      const cleanup = vi.fn();
      const cmd = defineCommand({
        name: "test",
        run: async () => {
          started.resolve();
          await finish.promise;
        },
        cleanup,
      });

      const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
      await started.promise;
      process[name].emit("error", outputError("EIO"));
      finish.resolve();
      const result = await lifecycle;

      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(1);
      expect(result.exitCode).toBe(1);
    },
  );

  it("does not run cleanup again when the output fails with EIO during an interrupt", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    const cleaning = deferred();
    const finishCleanup = deferred();
    const cleanup = vi.fn(async () => {
      cleaning.resolve();
      await finishCleanup.promise;
    });
    const cmd = defineCommand({
      name: "test",
      run: async () => {
        started.resolve();
        await finish.promise;
      },
      cleanup,
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    const interrupt = sendStopSignal();
    await cleaning.promise;
    process.stdout.emit("error", outputError("EIO"));
    finishCleanup.resolve();
    finish.resolve();
    await interrupt;
    await lifecycle;

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("leaves an output error other than EIO uncaught", async () => {
    const started = deferred();
    const finish = deferred();
    const cmd = defineCommand({
      name: "test",
      run: async () => {
        started.resolve();
        await finish.promise;
      },
    });
    const listeners = process.stdout.listeners("error");
    process.stdout.removeAllListeners("error");
    try {
      const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
      await started.promise;

      expect(() => process.stdout.emit("error", outputError("EPIPE"))).toThrow("write EPIPE");

      finish.resolve();
      await lifecycle;
      expect(process.stdout.listenerCount("error")).toBe(0);
    } finally {
      for (const listener of listeners) process.stdout.on("error", listener as () => void);
    }
  });

  it.each<{ options: unknown }>([{ options: {} }, { options: { interruptOn: null } }])(
    "interrupts on every stop signal with gracefulShutdown $options",
    async ({ options }) => {
      using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      const started = deferred();
      const finish = deferred();
      const cmd = defineCommand({
        name: "test",
        gracefulShutdown: options as GracefulShutdownOptions,
        run: async () => {
          started.resolve();
          await finish.promise;
        },
      });

      const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
      await started.promise;
      await sendStopSignal("SIGINT");
      expect(exit).not.toHaveBeenCalled();
      await sendStopSignal("SIGTERM");
      finish.resolve();
      const result = await lifecycle;

      expect(exit).toHaveBeenCalledWith(1);
      expect(result.exitCode).toBe(1);
    },
  );

  it.each<{
    name: string;
    gracefulShutdown: true | GracefulShutdownOptions;
    close: () => Promise<void> | void;
    deadline: number;
  }>([
    {
      name: "SIGHUP",
      gracefulShutdown: true,
      close: () => sendStopSignal("SIGHUP"),
      deadline: 30_000,
    },
    {
      name: "an EIO output error",
      gracefulShutdown: true,
      close: () => void process.stdout.emit("error", outputError("EIO")),
      deadline: 30_000,
    },
    {
      name: "SIGHUP with its own terminalCloseTimeoutMs",
      gracefulShutdown: { terminalCloseTimeoutMs: 60_000 },
      close: () => sendStopSignal("SIGHUP"),
      deadline: 60_000,
    },
    {
      name: "SIGHUP with a terminalCloseTimeoutMs longer than a timer can wait",
      gracefulShutdown: { terminalCloseTimeoutMs: 30 * 24 * 60 * 60 * 1000 },
      close: () => sendStopSignal("SIGHUP"),
      deadline: 2 ** 31 - 1,
    },
  ])(
    "exits a run that has not stopped $deadline ms after $name",
    async ({ gracefulShutdown, close, deadline }) => {
      using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      const started = deferred();
      const finish = deferred();
      const cmd = defineCommand({
        name: "test",
        gracefulShutdown,
        run: async () => {
          started.resolve();
          await finish.promise;
        },
      });

      const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
      await started.promise;
      await close();
      vi.advanceTimersByTime(deadline - 1);
      expect(exit).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(exit).toHaveBeenCalledWith(1);

      finish.resolve();
      await lifecycle;
    },
  );

  it.each<{ name: string; gracefulShutdown: true | GracefulShutdownOptions; signal: StopSignal }>([
    { name: "SIGINT", gracefulShutdown: true, signal: "SIGINT" },
    {
      name: "SIGHUP with terminalCloseTimeoutMs: Infinity",
      gracefulShutdown: { terminalCloseTimeoutMs: Number.POSITIVE_INFINITY },
      signal: "SIGHUP",
    },
  ])("sets no deadline on a stopping run after $name", async ({ gracefulShutdown, signal }) => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    const cmd = defineCommand({
      name: "test",
      gracefulShutdown,
      run: async () => {
        started.resolve();
        await finish.promise;
      },
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    await sendStopSignal(signal);
    vi.advanceTimersByTime(2 ** 31);
    finish.resolve();
    await lifecycle;

    expect(exit).not.toHaveBeenCalled();
  });

  it("exits a cleanup that has not finished 30000 ms after SIGHUP", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    const finishCleanup = deferred();
    const cmd = defineCommand({
      name: "test",
      run: async () => {
        started.resolve();
        await finish.promise;
      },
      cleanup: () => finishCleanup.promise,
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    const interrupt = sendStopSignal("SIGHUP");
    vi.advanceTimersByTime(30_000);
    expect(exit).toHaveBeenCalledWith(1);

    finishCleanup.resolve();
    finish.resolve();
    await interrupt;
    await lifecycle;
  });

  // `console` discards write errors only on a stream that nothing listens to
  it.each([true, false])("adds no error listener to an output whose isTTY is %s", async (isTTY) => {
    Object.defineProperty(process.stdout, "isTTY", { value: isTTY, configurable: true });
    const before = process.stdout.listenerCount("error");
    let during: number | undefined;
    const cmd = defineCommand({
      name: "test",
      run: () => {
        during = process.stdout.listenerCount("error");
      },
    });

    await executeLifecycle(cmd, {}, { handleSignals: true });

    expect(during).toBe(before);
  });

  it("keeps ignoring output errors after SIGHUP", async () => {
    Object.defineProperty(process.stdout, "isTTY", { value: false, configurable: true });
    const cmd = defineCommand({
      name: "test",
      gracefulShutdown: true,
      run: async () => {
        await sendStopSignal("SIGHUP");
      },
      cleanup: () => {
        process.stdout.emit("error", outputError("EPIPE"));
      },
    });

    const result = await executeLifecycle(cmd, {}, { handleSignals: true });

    expect(result.success).toBe(true);
  });

  it.each<{ name: string; close: () => Promise<void> | void }>([
    { name: "SIGHUP", close: () => sendStopSignal("SIGHUP") },
    {
      name: "an EIO output error",
      close: () => void process.stdout.emit("error", outputError("EIO")),
    },
  ])(
    "finishes the cleanup that follows run when the terminal closes with $name",
    async ({ close }) => {
      using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      const cleaning = deferred();
      const finishCleanup = deferred();
      let cleanupDone = false;
      const cmd = defineCommand({
        name: "test",
        run: () => "done",
        cleanup: async () => {
          cleaning.resolve();
          await finishCleanup.promise;
          cleanupDone = true;
        },
      });

      const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
      await cleaning.promise;
      expect(process.listenerCount("SIGHUP")).toBeGreaterThan(0);
      await close();
      expect(exit).not.toHaveBeenCalled();
      vi.advanceTimersByTime(30_000);
      expect(exit).toHaveBeenCalledWith(1);
      finishCleanup.resolve();

      await expect(lifecycle).resolves.toMatchObject({ success: true });
      expect(cleanupDone).toBe(true);
    },
  );

  it("lets SIGHUP arrive during the cleanup of an interrupted command", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const started = deferred();
    const finish = deferred();
    const finishCleanup = deferred();
    const cleanup = vi.fn(() => finishCleanup.promise);
    const cmd = defineCommand({
      name: "test",
      run: async () => {
        started.resolve();
        await finish.promise;
      },
      cleanup,
    });

    const lifecycle = executeLifecycle(cmd, {}, { handleSignals: true });
    await started.promise;
    const interrupt = sendStopSignal("SIGINT");
    expect(process.listenerCount("SIGHUP")).toBeGreaterThan(0);
    await sendStopSignal("SIGHUP");
    vi.advanceTimersByTime(30_000);
    expect(exit).toHaveBeenCalledWith(1);
    expect(cleanup).toHaveBeenCalledTimes(1);

    finishCleanup.resolve();
    finish.resolve();
    await interrupt;
    await lifecycle;
  });

  it("keeps handling SIGHUP until runMain has run the global cleanup", async () => {
    using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const before = process.listenerCount("SIGHUP");
    let during: number | undefined;
    const cmd = defineCommand({ name: "test", run: () => {} });

    await runMain(cmd, {
      cleanup: () => {
        during = process.listenerCount("SIGHUP");
      },
    });

    expect(during).toBe(before + 1);
    expect(process.listenerCount("SIGHUP")).toBe(before);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it.each<{ path: string; argv: string[]; setup?: () => void; exitCode: number }>([
    { path: "--help", argv: ["--help"], exitCode: 0 },
    { path: "an unknown option", argv: ["--nope"], exitCode: 2 },
    {
      path: "a failing global setup",
      argv: [],
      setup: () => {
        throw new Error("setup failed");
      },
      exitCode: 1,
    },
  ])(
    "keeps handling SIGHUP during the global cleanup after $path",
    async ({ argv, setup, exitCode }) => {
      using exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      using _log = vi.spyOn(console, "log").mockImplementation(() => {});
      using _error = vi.spyOn(console, "error").mockImplementation(() => {});
      const originalArgv = process.argv;
      process.argv = [...originalArgv.slice(0, 2), ...argv];
      const before = process.listenerCount("SIGHUP");
      const during: number[] = [];
      const cmd = defineCommand({ name: "test", args: z.strictObject({}), run: () => {} });

      try {
        await runMain(cmd, {
          ...(setup && { setup }),
          cleanup: () => {
            during.push(process.listenerCount("SIGHUP"));
          },
        });
      } finally {
        process.argv = originalArgv;
      }

      expect(during[0]).toBe(before + 1);
      expect(exit.mock.calls[0]).toEqual([exitCode]);
    },
  );
});
