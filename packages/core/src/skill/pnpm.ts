import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parse } from "yaml";

/**
 * Is `slot` a symlink that pnpm created for a dependency's agent skill?
 *
 * pnpm records them as `linkedSkills` in `node_modules/.modules.yaml`, relative
 * to the workspace root. The record is used instead of the link target because
 * a symlink-mode install from this CLI can point at the very same package
 * directory (hoisted linker), and pnpm's global virtual store puts its targets
 * outside `node_modules` of the project.
 */
export function isPnpmLinked(slot: string): boolean {
  if (!isSymlink(slot)) return false;
  const location = withRealParent(slot);
  for (let dir = dirname(resolve(slot)); ; dir = dirname(dir)) {
    if (linkedSkills(dir).some((path) => withRealParent(resolve(dir, path)) === location)) {
      return true;
    }
    if (dirname(dir) === dir) return false;
  }
}

function linkedSkills(root: string): string[] {
  try {
    const content = readFileSync(join(root, "node_modules", ".modules.yaml"), "utf-8");
    const list: unknown = parse(content)?.linkedSkills;
    return Array.isArray(list) ? list.filter((path) => typeof path === "string") : [];
  } catch {
    return [];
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
