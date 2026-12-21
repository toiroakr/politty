---
"politty": patch
"@politty/zod": patch
"@politty/valibot": patch
"@politty/zod-mini": patch
"@politty/loculus": patch
"@politty/standard": patch
---

Export `extractGlobalArgs(argv, extractedGlobalFields)`, which reads the global options from a command line without knowing the command, wherever they sit relative to a subcommand name, and ignores everything after `--`. A program that has to read `--json`, `--profile` or `--env-file` before it has resolved the command no longer needs its own argv scanner: it reads short-option bundles whose letters are all global options (`-je .env`), attached values (`-pNAME`) and negation spellings (`--noJson`) as the parser does.
