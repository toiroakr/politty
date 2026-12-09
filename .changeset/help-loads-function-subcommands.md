---
"politty": patch
"@politty/zod": patch
"@politty/valibot": patch
"@politty/zod-mini": patch
"@politty/loculus": patch
"@politty/standard": patch
---

Make `--help`, `--help-all` and `--help-json` describe subcommands registered as loader functions (`heavy: async () => heavyCommand`).

Help used to list such a subcommand by name only, with no description, options, or nested subcommands, because it carries no synchronous metadata. `--help` now calls the loader functions of the direct subcommands of the command it shows, and `--help-all` and `--help-json` call them at every level. A loader that throws leaves its subcommand listed by name only. Aliases of a command that a loader function returns are still not listed, since routing cannot resolve them. `generateHelp` and `generateHelpData` stay synchronous and take the loaded commands in the new `loadedSubCommands` option.
