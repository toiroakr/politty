import { spawn } from "child_process";
import { unlinkSync, writeFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const TEMP_APP_PATH = join(__dirname, "temp-signal-app.ts");

// Bridge for the Windows test driver: Node.js on Windows does not deliver
// POSIX signals from `process.kill(pid, "SIGINT")`, so the harness sends an
// IPC message and the child re-emits the signal on itself. The runtime's
// `process.on("SIGINT" | "SIGTERM")` handlers are exercised the same way they
// are by a real Ctrl+C in the console.
const SIGNAL_BRIDGE = `
process.on("message", (msg) => {
  if (msg && typeof msg === "object" && msg.type === "signal") {
    process.emit(msg.name, msg.name);
  }
});
`;

const APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  run: async () => {
    console.log("READY");
    // Keep alive
    await new Promise((resolve) => setTimeout(resolve, 5000));
  },
  cleanup: async () => {
    console.log("CLEANUP_CALLED");
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

const CLOSED_TERMINAL_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  run: async () => {
    console.log("READY");
    await new Promise((resolve) => setTimeout(resolve, 5000));
  },
  cleanup: async () => {
    process.stdout.emit("error", new Error("write EIO"));
    process.stderr.emit("error", new Error("write EIO"));
    console.log("CLEANUP_STARTED");
    await new Promise((resolve) => setTimeout(resolve, 300));
    console.log("CLEANUP_DONE");
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

const GLOBAL_LIFECYCLE_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  run: async () => {
    console.log("READY");
    await new Promise((resolve) => setTimeout(resolve, 5000));
  },
  cleanup: async ({ error }) => {
    console.log("COMMAND_CLEANUP:" + (error ? error.message : "no-error"));
  },
});

runMain(command, {
  setup: () => {
    console.log("GLOBAL_SETUP");
  },
  cleanup: ({ error }) => {
    console.log("GLOBAL_CLEANUP:" + (error ? error.message : "no-error"));
  },
});
${SIGNAL_BRIDGE}
`;

const GRACEFUL_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  gracefulShutdown: true,
  run: async (args) => {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 5000);
      args.$signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        console.log("STOPPING");
        resolve(undefined);
      });
      console.log("READY");
    });
  },
  cleanup: async ({ error }) => {
    console.log("COMMAND_CLEANUP:" + (error ? error.message : "no-error"));
  },
});

runMain(command, {
  cleanup: ({ error }) => {
    console.log("GLOBAL_CLEANUP:" + (error ? error.message : "no-error"));
  },
});
${SIGNAL_BRIDGE}
`;

const GRACEFUL_STUCK_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  gracefulShutdown: true,
  run: async (args) => {
    args.$signal?.addEventListener("abort", () => {
      console.log("STOP_REQUESTED");
    });
    console.log("READY");
    await new Promise((resolve) => setTimeout(resolve, 5000));
  },
  cleanup: async ({ error }) => {
    console.log("COMMAND_CLEANUP:" + (error ? error.message : "no-error"));
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

const GRACEFUL_SETTLING_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  gracefulShutdown: { interruptOn: ["SIGINT"] },
  run: async (args) => {
    const stopped = new Promise((resolve) => args.$signal?.addEventListener("abort", resolve));
    const alive = setTimeout(() => {}, 5000);
    console.log("READY");
    await stopped;
    clearTimeout(alive);
    console.log("SETTLING");
    await new Promise((resolve) => setTimeout(resolve, 500));
    console.log("SETTLED");
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

const NEVER_STOPPING_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  gracefulShutdown: { terminalCloseTimeoutMs: 200 },
  run: async () => {
    setInterval(() => {}, 1000);
    console.log("READY");
    await new Promise(() => {});
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

// Once run stops its interval, nothing but the deadline keeps the process alive
const HANDLELESS_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  gracefulShutdown: { terminalCloseTimeoutMs: 200 },
  run: async (args) => {
    const interval = setInterval(() => {}, 1000);
    args.$signal.addEventListener("abort", () => clearInterval(interval));
    console.log("READY");
    await new Promise(() => {});
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

const SLOW_CLEANUP_AFTER_RUN_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  run: () => {},
  cleanup: async () => {
    console.log("CLEANING");
    await new Promise((resolve) => setTimeout(resolve, 300));
    console.log("CLEANUP_DONE");
  },
});

runMain(command);
${SIGNAL_BRIDGE}
`;

const GRACEFUL_SLOW_CLEANUP_APP_CODE = `
import { defineCommand, runMain } from "../packages/zod/src/index.js";

const command = defineCommand({
  name: "signal-test",
  gracefulShutdown: true,
  run: async (args) => {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 5000);
      args.$signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve(undefined);
      });
      console.log("READY");
    });
  },
  cleanup: async () => {
    console.log("CLEANUP_STARTED");
    await new Promise((resolve) => setTimeout(resolve, 5000));
    console.log("CLEANUP_DONE");
  },
});

runMain(command, {
  cleanup: () => {
    console.log("GLOBAL_CLEANUP");
  },
});
${SIGNAL_BRIDGE}
`;

function runSignalApp(
  code: string,
  signalAfter: readonly string[] = ["READY"],
  signals: readonly NodeJS.Signals[] = signalAfter.map(() => "SIGINT"),
): Promise<{ output: string; errorOutput: string; code: number | null; signal: string | null }> {
  const tempPath = TEMP_APP_PATH;
  writeFileSync(tempPath, code);

  return new Promise((resolve, reject) => {
    const isWindows = process.platform === "win32";
    const stdio: ("ignore" | "pipe" | "ipc")[] = isWindows
      ? ["ignore", "pipe", "pipe", "ipc"]
      : ["ignore", "pipe", "pipe"];
    const child = spawn(process.execPath, ["--import", "tsx/esm", tempPath], {
      stdio,
      cwd: join(__dirname, ".."),
      detached: !isWindows,
      // An app that a broken deadline leaves running would outlive the test
      timeout: 8000,
      killSignal: "SIGKILL",
    });

    let output = "";
    let errorOutput = "";
    let signalsSent = 0;

    child.stdout!.on("data", (data) => {
      output += data.toString();
      while (signalsSent < signalAfter.length && output.includes(signalAfter[signalsSent]!)) {
        const name = signals[signalsSent++]!;
        if (isWindows) {
          if (child.connected) child.send({ type: "signal", name });
        } else {
          try {
            process.kill(-child.pid!, name);
          } catch {}
        }
      }
    });

    child.stderr!.on("data", (data) => {
      errorOutput += data.toString();
    });

    child.on("close", (code, signal) => {
      try {
        unlinkSync(tempPath);
      } catch {}
      resolve({ output, errorOutput, code, signal });
    });

    child.on("error", (err) => {
      try {
        unlinkSync(tempPath);
      } catch {}
      reject(err);
    });
  });
}

describe("Signal Handling", () => {
  it("should run cleanup on SIGINT", async () => {
    const { output, code, signal } = await runSignalApp(APP_CODE);

    expect(output).toContain("CLEANUP_CALLED");
    if (code !== null) {
      expect([1, 130]).toContain(code);
    } else {
      expect(signal).toBe("SIGINT");
    }
  }, 10000);

  // Closing a terminal makes its output fail, and many shells pass on the SIGHUP the kernel sends
  it("should run cleanup when the terminal closes", async () => {
    const { output, code } = await runSignalApp(
      CLOSED_TERMINAL_APP_CODE,
      ["READY", "CLEANUP_STARTED"],
      ["SIGHUP", "SIGHUP"],
    );

    expect(output).toContain("CLEANUP_DONE");
    expect(code).toBe(1);
  }, 10000);

  it("should not report success for a command left with nothing to wait on", async () => {
    const { code } = await runSignalApp(HANDLELESS_APP_CODE, ["READY"], ["SIGHUP"]);

    expect(code).toBe(1);
  }, 10000);

  it("should finish the cleanup that follows run when the terminal closes", async () => {
    const { output, code } = await runSignalApp(
      SLOW_CLEANUP_AFTER_RUN_APP_CODE,
      ["CLEANING"],
      ["SIGHUP"],
    );

    expect(output).toContain("CLEANUP_DONE");
    expect(code).toBe(0);
  }, 10000);

  it("should end a command that does not stop after the terminal closes", async () => {
    const { code } = await runSignalApp(NEVER_STOPPING_APP_CODE, ["READY"], ["SIGHUP"]);

    expect(code).toBe(1);
  }, 10000);

  it("should pass error to per-command cleanup and run global cleanup on signal", async () => {
    const { output, code, signal } = await runSignalApp(GLOBAL_LIFECYCLE_APP_CODE);

    expect(output).toContain("GLOBAL_SETUP");
    expect(output).toContain("COMMAND_CLEANUP:Process interrupted");
    expect(output).toContain("GLOBAL_CLEANUP:Process interrupted");
    if (code !== null) {
      expect([1, 130]).toContain(code);
    } else {
      expect(signal).toBe("SIGINT");
    }
  }, 10000);

  it("should exit 0 when a gracefulShutdown run returns after a stop signal", async () => {
    const { output, errorOutput, code } = await runSignalApp(GRACEFUL_APP_CODE);

    expect(output).toContain("STOPPING");
    expect(output).toContain("COMMAND_CLEANUP:no-error");
    expect(output).toContain("GLOBAL_CLEANUP:no-error");
    expect(errorOutput).not.toContain("Process interrupted");
    expect(code).toBe(0);
  }, 10000);

  it("should interrupt a gracefulShutdown run on the second stop signal", async () => {
    const { output, code } = await runSignalApp(GRACEFUL_STUCK_APP_CODE, [
      "READY",
      "STOP_REQUESTED",
    ]);

    expect(output).toMatch(/STOP_REQUESTED[\s\S]*COMMAND_CLEANUP:Process interrupted/);
    expect(code).toBe(1);
  }, 10000);

  it("should let a gracefulShutdown run settle through a signal it does not interrupt on", async () => {
    const { output, code } = await runSignalApp(
      GRACEFUL_SETTLING_APP_CODE,
      ["READY", "SETTLING"],
      ["SIGINT", "SIGTERM"],
    );

    expect(output).toContain("SETTLED");
    expect(code).toBe(0);
  }, 10000);

  // The Windows bridge emits signals as events, which cannot reproduce the default termination
  it.skipIf(process.platform === "win32")(
    "should end the process at once on a signal after a gracefulShutdown run returns",
    async () => {
      const { output, code, signal } = await runSignalApp(GRACEFUL_SLOW_CLEANUP_APP_CODE, [
        "READY",
        "CLEANUP_STARTED",
      ]);

      expect(output).toContain("CLEANUP_STARTED");
      expect(output).not.toContain("CLEANUP_DONE");
      expect(output).not.toContain("GLOBAL_CLEANUP");
      expect({ code, signal }).toEqual({ code: null, signal: "SIGINT" });
    },
    10000,
  );
});
