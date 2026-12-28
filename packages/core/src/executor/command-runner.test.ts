import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineCommand } from "../core/command.js";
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
});
