import { errorMonitor } from "node:events";

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Keeps cleanup alive when the terminal closes, and ends what hangs after it
 * @internal
 */
export function createTerminalCloseGuard(givenTimeout?: () => number | undefined) {
  let closed = false;
  let onStopRequest: (() => void) | undefined;

  // A closed terminal fails every write, and its shell can send SIGHUP again
  const close = () => {
    if (closed) return;
    closed = true;
    process.on("SIGHUP", () => {});
    for (const output of [process.stdout, process.stderr]) output.on("error", () => {});

    // No one is left to stop a command that hangs from here
    const given = givenTimeout?.();
    const timeout = typeof given === "number" && given >= 0 ? given : DEFAULT_TIMEOUT_MS;
    // Not unref'ed: a shutdown left with nothing else to wait on would exit with code 0.
    // setTimeout fires at once for a delay over 2 ** 31 - 1
    if (timeout !== Number.POSITIVE_INFINITY) {
      setTimeout(() => process.exit(1), Math.min(timeout, 2 ** 31 - 1));
    }
  };

  // A write to a closed terminal can fail with EIO before its SIGHUP is delivered. Observed
  // through `errorMonitor`: an `error` listener would make `console` throw what it discards
  const onOutputError = (e: NodeJS.ErrnoException) => {
    if (!closed && e.code === "EIO") (onStopRequest ?? close)();
  };

  return {
    close,
    /** Listens for EIO, which asks `stopRequest` to stop while there is something to stop */
    watchOutputs(stopRequest?: () => void) {
      onStopRequest = stopRequest;
      // Only a terminal reports EIO
      for (const output of [process.stdout, process.stderr]) {
        if (output.isTTY) output.on(errorMonitor, onOutputError);
      }
    },
    /** Takes SIGHUP once nothing is left that it could interrupt */
    ignoreHangup() {
      onStopRequest = undefined;
      if (!closed) process.on("SIGHUP", close);
    },
    release() {
      process.off("SIGHUP", close);
      for (const output of [process.stdout, process.stderr]) {
        output.off(errorMonitor, onOutputError);
      }
    },
  };
}
