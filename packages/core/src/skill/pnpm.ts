import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parse } from "yaml";

/**
 * Is `slot` a symlink that pnpm created for a dependency's agent skill?
 *
 * pnpm documents that it lists its links in a `# pnpm` block of a `.gitignore`
 * in each skill directory (https://pnpm.io/agent-skills). It writes no block
 * under `skills.gitignore: false`, and documents no other record, so the
 * `linkedSkills` it keeps in `.modules.yaml` of its modules directory covers that
 * case.
 * The link target alone cannot tell: a symlink-mode install from this CLI can
 * point at the very same package directory.
 *
 * Throws when a record exists but cannot be read, so that a link is never
 * replaced on a guess.
 */
export function isPnpmLinked(slot: string): boolean {
  if (!isSymlink(slot)) return false;
  return isInGitignoreBlock(slot) || isInModulesYaml(slot);
}

function isInGitignoreBlock(slot: string): boolean {
  const lines = readIfPresent(join(dirname(slot), ".gitignore"))?.split(/\r?\n/) ?? [];
  const start = lines.indexOf("# pnpm");
  const end = lines.indexOf("# pnpm end", start + 1);
  return start !== -1 && end !== -1 && lines.slice(start + 1, end).includes(`/${basename(slot)}`);
}

/** `linkedSkills` paths are relative to the workspace root, an ancestor of the slot. */
function isInModulesYaml(slot: string): boolean {
  const location = withRealParent(slot);
  const roots = new Set([...ancestors(resolve(slot)), ...ancestors(location)]);
  return [...roots].some((root) =>
    linkedSkills(root).some((path) => withRealParent(resolve(root, path)) === location),
  );
}

function ancestors(path: string): string[] {
  const parent = dirname(path);
  return parent === path ? [] : [parent, ...ancestors(parent)];
}

function linkedSkills(root: string): string[] {
  const modulesDir = setting(join(root, "pnpm-workspace.yaml"), "modulesDir");
  const file = resolve(
    root,
    typeof modulesDir === "string" ? modulesDir : "node_modules",
    ".modules.yaml",
  );
  const list = setting(file, "linkedSkills");
  return Array.isArray(list) ? list.filter((path) => typeof path === "string") : [];
}

function setting(file: string, key: string): unknown {
  const content = readIfPresent(file);
  // Parsing is slow on large workspaces, and most never set these keys.
  if (!content?.includes(key)) return undefined;
  try {
    return parse(content)?.[key];
  } catch (cause) {
    throw new Error(`Failed to parse ${file}`, { cause });
  }
}

function readIfPresent(file: string): string | undefined {
  try {
    return readFileSync(file, "utf-8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** Resolve the directory holding `path` but not `path` itself. */
function withRealParent(path: string): string {
  try {
    return join(realpathSync(dirname(path)), basename(path));
  } catch {
    return resolve(path);
  }
}
