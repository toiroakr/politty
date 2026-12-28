import { getFieldValue } from "../adapter/unflatten.js";
import type { ResolvedFieldMeta } from "../core/schema-extractor.js";
import { loadRequiredPackages } from "../package-requirements.js";
import type {
  AnyCommand,
  CleanupContext,
  CollectedLogs,
  GlobalCleanupContext,
  RunResult,
  SetupContext,
  StopSignal,
} from "../types.js";
import { createLogCollector, emptyLogs, mergeLogs } from "./log-collector.js";

const STOP_SIGNALS: readonly StopSignal[] = ["SIGINT", "SIGTERM", "SIGHUP"];
const DEFAULT_TERMINAL_CLOSE_TIMEOUT_MS = 30_000;

/**
 * Options for lifecycle execution
 */
export interface ExecuteLifecycleOptions {
  packageFields?: readonly ResolvedFieldMeta[] | undefined;
  packageDiscriminators?: readonly string[] | undefined;
  /** Handle signals (see `StopSignal`) */
  handleSignals?: boolean | undefined;
  /**
   * Takes over ending the protection against a closed terminal, so that it also covers
   * what the caller runs next
   */
  deferRelease?: ((release: () => void) => void) | undefined;
  /** Capture console output */
  captureLogs?: boolean | undefined;
  /** Existing logs to include in result (from runCommandInternal) */
  existingLogs?: CollectedLogs | undefined;
  /** Global cleanup hook to run on signal interruption (after per-command cleanup) */
  globalCleanup?: ((context: GlobalCleanupContext) => void | Promise<void>) | undefined;
}

/**
 * Execute a command lifecycle: setup → run → cleanup
 *
 * This is an internal function that executes the command's lifecycle hooks.
 * For running commands with argument parsing, use `runCommand` instead.
 *
 * @param command - The command to execute
 * @param args - Already validated arguments
 * @param options - Lifecycle options
 * @returns The result of command execution
 * @internal
 */
export async function executeLifecycle<TResult = unknown>(
  command: AnyCommand,
  args: unknown,
  _options: ExecuteLifecycleOptions = {},
): Promise<RunResult<TResult>> {
  let error: Error | undefined;
  let result: TResult | undefined;

  const shouldCollectLogs = _options.captureLogs ?? false;
  const collector = shouldCollectLogs ? createLogCollector() : null;
  collector?.start();

  const setupContext: SetupContext<unknown> = {
    args,
  };

  const cleanupContext: CleanupContext<unknown> = {
    args,
    error,
  };

  const stopController = new AbortController();
  if (typeof args === "object" && args !== null) {
    Object.defineProperty(args, "$signal", {
      value: stopController.signal,
      enumerable: false,
    });
  }
  let running = false;
  let interruption: Promise<void> | undefined;

  // Signal handler
  let signalHandler: ((signal: NodeJS.Signals) => Promise<void>) | undefined;
  // What a closed terminal does: a stop request at first, later only the deadline
  let onHangup: (() => void) | undefined;
  // What keeps cleanup alive through SIGHUP once signals no longer interrupt
  let ignoreHangup: (() => void) | undefined;
  let terminalClosed = false;
  // A write to a closed terminal can fail with EIO before its SIGHUP is delivered
  const onOutputError = function (this: NodeJS.WriteStream, e: NodeJS.ErrnoException) {
    if (terminalClosed) return;
    if (e.code !== "EIO") {
      // Rethrow only when nothing else listens, so that the error ends the process as it would
      if (this.listenerCount("error") === 1) throw e;
    } else {
      onHangup?.();
    }
  };
  const stopInterrupting = () => {
    if (!signalHandler) return;
    // Added before the removal, so that SIGHUP stays listened to
    if (ignoreHangup && !terminalClosed) process.on("SIGHUP", ignoreHangup);
    for (const signal of STOP_SIGNALS) process.off(signal, signalHandler);
    signalHandler = undefined;
    onHangup = ignoreHangup;
  };
  const release = () => {
    if (ignoreHangup) process.off("SIGHUP", ignoreHangup);
    for (const output of [process.stdout, process.stderr]) output.off("error", onOutputError);
  };

  if (_options.handleSignals) {
    const interrupt = async () => {
      // Remove listeners to prevent multiple calls
      stopInterrupting();

      const signalError = new Error("Process interrupted");
      cleanupContext.error = signalError;

      // Run per-command cleanup
      if (command.cleanup) {
        try {
          await command.cleanup(cleanupContext);
        } catch (e) {
          console.error("Error during signal cleanup:", e);
        }
      }

      // Run global cleanup
      if (_options.globalCleanup) {
        try {
          await _options.globalCleanup({ error: signalError });
        } catch (e) {
          console.error("Error during global signal cleanup:", e);
        }
      }

      // Stop log collection before exit
      collector?.stop();

      // Flush stdout before exit to prevent truncated output.
      // Use writableNeedDrain with a timeout to avoid hanging indefinitely.
      if (process.stdout.writableNeedDrain) {
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(() => {
            process.stdout.off("drain", onDrain);
            resolve();
          }, 200);
          const onDrain = () => {
            clearTimeout(timeout);
            resolve();
          };
          process.stdout.once("drain", onDrain);
        });
      }

      // Exit
      process.exit(1);
    };

    // A closed terminal fails every write, and its shell can send SIGHUP again
    const outliveTerminal = () => {
      terminalClosed = true;
      // Added before the removal: with no listener in between, a SIGHUP would end the process
      process.on("SIGHUP", () => {});
      if (signalHandler) process.off("SIGHUP", signalHandler);
      for (const output of [process.stdout, process.stderr]) output.on("error", () => {});

      // No one is left to stop a command that hangs from here
      const given =
        typeof command.gracefulShutdown === "object"
          ? command.gracefulShutdown?.terminalCloseTimeoutMs
          : undefined;
      const timeout =
        typeof given === "number" && given >= 0 ? given : DEFAULT_TERMINAL_CLOSE_TIMEOUT_MS;
      // setTimeout fires at once for a delay over 2 ** 31 - 1, such as Infinity
      if (timeout < 2 ** 31) setTimeout(() => process.exit(1), timeout).unref();
    };

    ignoreHangup = () => {
      if (!terminalClosed) outliveTerminal();
    };
    onHangup = () => void signalHandler?.("SIGHUP");

    signalHandler = (signal: NodeJS.Signals) => {
      if (signal === "SIGHUP") outliveTerminal();
      const alreadyStopping = stopController.signal.aborted;
      stopController.abort();
      const { gracefulShutdown } = command;
      // Not `??`: an untyped caller can pass a non-array, and `includes` on it would skip cleanup
      const interruptOn: readonly NodeJS.Signals[] =
        typeof gracefulShutdown === "object" && Array.isArray(gracefulShutdown?.interruptOn)
          ? gracefulShutdown.interruptOn
          : STOP_SIGNALS;
      if (gracefulShutdown && running && !(alreadyStopping && interruptOn.includes(signal))) {
        return Promise.resolve();
      }
      interruption = interrupt();
      return interruption;
    };

    for (const signal of STOP_SIGNALS) process.on(signal, signalHandler);
    // Only a terminal reports EIO. A listener on another stream would make `console`
    // stop discarding write errors such as the EPIPE of `| head`
    for (const output of [process.stdout, process.stderr]) {
      if (output.isTTY) output.on("error", onOutputError);
    }
  }

  try {
    if (command.requiredPackages?.length) {
      await loadRequiredPackages(command.requiredPackages, args);
    }
    const packageArgs = (typeof args === "object" && args !== null ? args : {}) as Record<
      string,
      unknown
    >;
    for (const field of _options.packageFields ?? []) {
      if (
        field.requiredPackages?.length &&
        (field.nested
          ? getFieldValue(packageArgs, field) !== undefined
          : field.name in packageArgs) &&
        (_options.packageDiscriminators?.includes(field.name) ||
          getFieldValue(packageArgs, field) === true)
      ) {
        await loadRequiredPackages(field.requiredPackages, args);
      }
    }
    // Execute setup
    if (command.setup && !interruption) {
      await command.setup(setupContext);
    }

    // Execute run
    if (command.run && !interruption) {
      running = true;
      result = await command.run(args);
    }
  } catch (e) {
    error = e instanceof Error ? e : new Error(String(e));
  } finally {
    running = false;
    stopInterrupting();
  }

  if (interruption) {
    // The interrupt runs cleanup itself and then exits the process
    await interruption;
    error = cleanupContext.error;
  } else if (command.cleanup) {
    // Update error in context
    cleanupContext.error = error;

    try {
      await command.cleanup(cleanupContext);
    } catch (cleanupError) {
      // If cleanup fails and there was no previous error, use cleanup error
      if (!error) {
        error = cleanupError instanceof Error ? cleanupError : new Error(String(cleanupError));
      }
    }
  }

  if (_options.deferRelease) _options.deferRelease(release);
  else release();

  // Stop log collection
  collector?.stop();

  // Merge existing logs with collected logs
  const existingLogs = _options.existingLogs ?? emptyLogs();
  const collectedLogs = collector?.getLogs() ?? emptyLogs();
  const logs = mergeLogs(existingLogs, collectedLogs);

  if (error) {
    return {
      success: false,
      error,
      exitCode: 1,
      logs,
    };
  }

  return {
    success: true,
    result,
    exitCode: 0,
    logs,
  };
}
