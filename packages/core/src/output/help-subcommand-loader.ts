import { isLazyCommand } from "../lazy.js";
import type { AnyCommand, SubCommandValue } from "../types.js";

/** Commands that loader-function subcommands returned, keyed by the loader function */
export type LoadedSubCommands = ReadonlyMap<SubCommandValue, AnyCommand>;

interface LoadState {
  /** Settled results; a loader that threw is absent */
  loaded: Map<SubCommandValue, AnyCommand>;
  /** The promise of each loader already called, so a loader registered under several parents runs once */
  pending: Map<SubCommandValue, Promise<AnyCommand | undefined>>;
  /** Commands whose subcommands were already walked, which also ends a loop back to an ancestor */
  walked: Set<AnyCommand>;
}

/**
 * Call the loader functions among `command`'s subcommands so that help can describe them: a
 * loader function carries no synchronous metadata, so help otherwise lists it by name only.
 * `depth` 1 loads the direct subcommands (`--help`); `"all"` also loads the ones below each
 * loaded command (`--help-all`, `--help-json`).
 *
 * Each loader runs at most once however many places register it. A loader that throws is left
 * out, so help still lists it by name. Subcommands whose names start with `__` are hidden from
 * help and are never loaded.
 */
export async function loadSubCommandsForHelp(
  command: AnyCommand,
  depth: 1 | "all",
): Promise<LoadedSubCommands> {
  const state: LoadState = { loaded: new Map(), pending: new Map(), walked: new Set() };
  await walk(command, depth, state);
  return state.loaded;
}

async function walk(command: AnyCommand, depth: 1 | "all", state: LoadState): Promise<void> {
  if (!command.subCommands || state.walked.has(command)) return;
  state.walked.add(command);

  await Promise.all(
    Object.entries(command.subCommands)
      .filter(([name]) => !name.startsWith("__"))
      .map(async ([, subCmd]) => {
        const child = await resolveChild(subCmd, state);
        if (child && depth === "all") await walk(child, depth, state);
      }),
  );
}

async function resolveChild(
  subCmd: SubCommandValue,
  state: LoadState,
): Promise<AnyCommand | undefined> {
  if (typeof subCmd !== "function") return isLazyCommand(subCmd) ? subCmd.meta : subCmd;

  let pending = state.pending.get(subCmd);
  if (!pending) {
    // An async wrapper turns a synchronous throw of a non-async loader into a rejection
    pending = (async () => subCmd())().then(
      (child) => {
        state.loaded.set(subCmd, child);
        return child;
      },
      () => undefined,
    );
    state.pending.set(subCmd, pending);
  }
  return pending;
}
