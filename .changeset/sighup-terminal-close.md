---
"@politty/loculus": patch
"@politty/standard": patch
"@politty/valibot": patch
"@politty/zod": patch
"@politty/zod-mini": patch
"politty": patch
---

Fix `cleanup` being skipped when the terminal closes: a second SIGHUP could end the process while the first was being handled, a write failing with `EIO` before SIGHUP arrived ended it with an uncaught error, and a terminal closed after `run` had returned cut `cleanup` and the global `cleanup` short.

After SIGHUP or such a write error, a command that has not ended within 30 seconds now exits with code 1. `gracefulShutdown: { terminalCloseTimeoutMs }` changes the limit, and `Infinity` removes it. `interruptOn` can be omitted, which means every stop signal.

Since the previous release, `runMain` stops a command on SIGHUP. With `gracefulShutdown: true`, a SIGHUP that follows another stop signal interrupts it. A command that has to finish releasing something after Ctrl+C even when the terminal is then closed can set `gracefulShutdown: { interruptOn: ["SIGINT", "SIGTERM"] }`.
