import { isLazyCommand } from "../lazy.js";
import type { AnyCommand, SubCommandValue } from "../types.js";

/** Commands that loader-function subcommands returned, keyed by the loader function */
export type LoadedSubCommands = ReadonlyMap<SubCommandValue, AnyCommand>;

/**
 * Call the loader functions among `command`'s subcommands so that help can describe them: a
 * loader function carries no synchronous metadata, so help otherwise lists it by name only.
 * `depth` 1 loads the direct subcommands (`--help`); `"all"` also loads the ones below each
 * loaded command (`--help-all`, `--help-json`).
 *
 * A loader that throws is left out, so help still lists it by name. Subcommands whose names
 * start with `__` are hidden from help and are never loaded.
 */
export async function loadSubCommandsForHelp(
  command: AnyCommand,
  depth: 1 | "all",
  loaded: Map<SubCommandValue, AnyCommand> = new Map(),
): Promise<LoadedSubCommands> {
  if (!command.subCommands) return loaded;

  await Promise.all(
    Object.entries(command.subCommands)
      .filter(([name]) => !name.startsWith("__"))
      .map(async ([, subCmd]) => {
        let child: AnyCommand;
        if (typeof subCmd === "function") {
          try {
            child = await subCmd();
          } catch {
            return;
          }
          loaded.set(subCmd, child);
        } else {
          child = isLazyCommand(subCmd) ? subCmd.meta : subCmd;
        }
        if (depth === "all") await loadSubCommandsForHelp(child, depth, loaded);
      }),
  );
  return loaded;
}
