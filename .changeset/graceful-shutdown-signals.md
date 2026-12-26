---
"@politty/loculus": patch
"@politty/standard": patch
"@politty/valibot": patch
"@politty/zod": patch
"@politty/zod-mini": patch
"politty": patch
---

`gracefulShutdown` accepts `{ interruptOn: [...] }`, which names the signals that interrupt a command while it is stopping. With `{ interruptOn: ["SIGINT"] }`, a SIGTERM that follows the first signal no longer cuts the shutdown short.

`runMain` now handles SIGHUP, which a closing terminal sends, like SIGINT and SIGTERM. The command's `cleanup` and the global `cleanup` run, where the process used to end at once. A command that listens to SIGHUP for something else, such as reloading its configuration, is stopped by it too.
