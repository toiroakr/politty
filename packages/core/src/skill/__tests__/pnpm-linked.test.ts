import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../output/logger.js";
import type { AnyCommand } from "../../types.js";
import {
  createSkillAddCommand,
  createSkillListCommand,
  createSkillRemoveCommand,
  createSkillSyncCommand,
} from "../commands.js";
import { resolveSkillOptions } from "../options.js";

const PACKAGE = "@my-agent/skills";
const CLI = "my-agent";
const AGENTS = ".agents/skills";
const CLAUDE = ".claude/skills";

let root: string;
let warn: ReturnType<typeof vi.spyOn>;
let info: ReturnType<typeof vi.spyOn>;

function writeSkill(dir: string, name: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: test\nmetadata:\n  politty-cli: "${PACKAGE}:${CLI}"\n---\n`,
  );
}

function options(cwd = root) {
  return resolveSkillOptions(
    { sourceDir: join(root, "source"), package: PACKAGE, mode: "copy", cwd },
    CLI,
  );
}

/** Lay out what `pnpm install` leaves behind for an approved skill. */
function pnpmLink(dirs: string[], { as = "s", workspace = root } = {}) {
  const shipped = join(workspace, "node_modules/.pnpm/p@1.0.0/node_modules/p/skills/s");
  writeSkill(shipped, "s");
  const recorded = dirs.map((dir) => `${dir}/${as}`);
  for (const path of recorded) {
    const slot = join(workspace, path);
    mkdirSync(dirname(slot), { recursive: true });
    symlinkSync(relative(dirname(slot), shipped), slot, "dir");
  }
  writeFileSync(
    join(workspace, "node_modules/.modules.yaml"),
    JSON.stringify({ linkedSkills: recorded }, null, 2),
  );
}

function run(command: AnyCommand, args: Record<string, unknown> = {}) {
  command.run?.({ name: [], exclude: [], verbose: false, json: false, ...args } as never);
}

const isLink = (path: string) => lstatSync(join(root, path)).isSymbolicLink();
const output = (spy: typeof warn) =>
  spy.mock.calls.map((call: unknown[]) => String(call[0])).join("\n");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "politty-pnpm-"));
  writeSkill(join(root, "source/s"), "s");
  warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
  info = vi.spyOn(logger, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe.each([
  ["canonical slot", [AGENTS]],
  ["agent slot", [CLAUDE]],
  ["both slots", [AGENTS, CLAUDE]],
])("skill linked by pnpm at the %s", (_layout, dirs) => {
  beforeEach(() => pnpmLink(dirs));

  const untouched = () => {
    for (const dir of [AGENTS, CLAUDE]) {
      if (dirs.includes(dir)) expect(isLink(`${dir}/s`)).toBe(true);
      else expect(existsSync(join(root, dir, "s"))).toBe(false);
    }
    expect(output(warn)).toContain("managed by pnpm");
  };

  it("is left as it is by add", () => {
    run(createSkillAddCommand(options()));
    untouched();
  });

  it("is left as it is by sync", () => {
    run(createSkillSyncCommand(options()));
    untouched();
    expect(output(info)).toContain("managed by pnpm");
  });

  it.each([{ name: undefined }, { name: "s" }])(
    "is left as it is by remove (name: $name)",
    ({ name }) => {
      run(createSkillRemoveCommand(options()), { name });
      untouched();
      expect(output(info)).not.toMatch(/nothing to remove|refusing to remove/);
    },
  );
});

describe("pnpm link detection", () => {
  it("reports status 'pnpm' in list", () => {
    pnpmLink([AGENTS]);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    run(createSkillListCommand(options()), { json: true });
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))[0].status).toBe("pnpm");
  });

  it("finds the record at the workspace root above the install directory", () => {
    const cwd = join(root, "packages/app");
    pnpmLink(["packages/app/.agents/skills"]);
    run(createSkillAddCommand(options(cwd)));
    expect(isLink("packages/app/.agents/skills/s")).toBe(true);
  });

  it("does not let sync reap a link pnpm named after the package", () => {
    pnpmLink([AGENTS], { as: "pnpm-p-s" });
    run(createSkillSyncCommand(options()));
    expect(isLink(`${AGENTS}/pnpm-p-s`)).toBe(true);
    expect(output(warn)).toContain("pnpm-p-s is a link managed by pnpm");
    expect(existsSync(join(root, AGENTS, "s/SKILL.md"))).toBe(true);
  });

  it("manages a symlink pnpm did not record", () => {
    pnpmLink([AGENTS]);
    writeFileSync(join(root, "node_modules/.modules.yaml"), JSON.stringify({ linkedSkills: [] }));
    run(createSkillAddCommand(options()));
    expect(isLink(`${AGENTS}/s`)).toBe(false);
  });

  it("manages a directory that has replaced a recorded link", () => {
    pnpmLink([AGENTS]);
    rmSync(join(root, AGENTS, "s"));
    writeSkill(join(root, AGENTS, "s"), "s");
    run(createSkillRemoveCommand(options()), { name: undefined });
    expect(existsSync(join(root, AGENTS, "s"))).toBe(false);
  });
});

describe("pnpm's records", () => {
  const block = (dir: string, ...names: string[]) =>
    writeFileSync(
      join(root, dir, ".gitignore"),
      ["node_modules", "# pnpm", ...names.map((n) => `/${n}`), "# pnpm end", ""].join("\n"),
    );
  const forgetModulesYaml = () => rmSync(join(root, "node_modules/.modules.yaml"));

  it("recognizes a link from the documented .gitignore block alone", () => {
    pnpmLink([AGENTS]);
    forgetModulesYaml();
    block(AGENTS, "s");
    run(createSkillAddCommand(options()));
    expect(isLink(`${AGENTS}/s`)).toBe(true);
  });

  it("manages a link listed only outside the pnpm block", () => {
    pnpmLink([AGENTS]);
    forgetModulesYaml();
    writeFileSync(join(root, AGENTS, ".gitignore"), "/s\n# pnpm\n# pnpm end\n");
    run(createSkillAddCommand(options()));
    expect(isLink(`${AGENTS}/s`)).toBe(false);
  });

  it("finds the record in the modules directory set by modulesDir", () => {
    pnpmLink([AGENTS]);
    forgetModulesYaml();
    writeFileSync(join(root, "pnpm-workspace.yaml"), "modulesDir: vendor\n");
    mkdirSync(join(root, "vendor"));
    writeFileSync(
      join(root, "vendor/.modules.yaml"),
      JSON.stringify({ linkedSkills: [`${AGENTS}/s`] }, null, 2),
    );
    run(createSkillAddCommand(options()));
    expect(isLink(`${AGENTS}/s`)).toBe(true);
  });

  it("changes nothing when the record cannot be parsed", () => {
    pnpmLink([AGENTS]);
    writeFileSync(join(root, "node_modules/.modules.yaml"), "linkedSkills: [");
    expect(() => run(createSkillAddCommand(options()))).toThrow(/\.modules\.yaml/);
    expect(isLink(`${AGENTS}/s`)).toBe(true);
  });

  it("finds the workspace record when cwd is reached through a symlink", () => {
    const outside = mkdtempSync(join(tmpdir(), "politty-alias-"));
    pnpmLink(["packages/app/.agents/skills"]);
    symlinkSync(join(root, "packages/app"), join(outside, "app"), "dir");
    run(createSkillAddCommand(options(join(outside, "app"))));
    expect(isLink("packages/app/.agents/skills/s")).toBe(true);
    rmSync(outside, { recursive: true, force: true });
  });
});

describe.each(["copy", "symlink"] as const)(
  "%s install when the agent dir links to .agents/skills",
  (mode) => {
    it("leaves one readable install", () => {
      mkdirSync(join(root, AGENTS), { recursive: true });
      mkdirSync(join(root, ".claude"));
      symlinkSync("../.agents/skills", join(root, CLAUDE), "dir");
      const command = createSkillAddCommand({ ...options(), mode });
      run(command);
      run(command);
      expect(existsSync(join(root, AGENTS, "s/SKILL.md"))).toBe(true);
      expect(isLink(CLAUDE)).toBe(true);
    });
  },
);

describe("add when the agent slot is occupied by someone else", () => {
  it("fails before writing the canonical slot", () => {
    mkdirSync(join(root, CLAUDE, "s"), { recursive: true });
    expect(() => run(createSkillAddCommand(options()))).toThrow(/Refusing to replace/);
    expect(existsSync(join(root, AGENTS, "s"))).toBe(false);
  });
});

describe("add when a file sits where the agent skill directory goes", () => {
  it("fails before writing the canonical slot", () => {
    mkdirSync(join(root, ".claude"));
    writeFileSync(join(root, CLAUDE), "");
    expect(() => run(createSkillAddCommand(options()))).toThrow(/not a directory/);
    expect(existsSync(join(root, AGENTS, "s"))).toBe(false);
  });
});

describe("add over a dangling agent link", () => {
  it("accepts one that reaches the canonical slot through a symlinked .agents", () => {
    mkdirSync(join(root, "store"));
    symlinkSync("store", join(root, ".agents"), "dir");
    mkdirSync(join(root, CLAUDE), { recursive: true });
    symlinkSync("../../.agents/skills/s", join(root, CLAUDE, "s"), "dir");
    run(createSkillAddCommand(options()));
    expect(existsSync(join(root, CLAUDE, "s/SKILL.md"))).toBe(true);
  });
});

describe("add when an ancestor of the agent slot is a dangling symlink", () => {
  it("fails before writing the canonical slot", () => {
    symlinkSync("nowhere", join(root, ".claude"), "dir");
    expect(() => run(createSkillAddCommand(options()))).toThrow(/not a directory/);
    expect(existsSync(join(root, AGENTS, "s"))).toBe(false);
  });
});

describe("add from a new source over an agent link to the old source", () => {
  it("moves both slots to the new source", () => {
    const add = (sourceDir: string) =>
      run(createSkillAddCommand({ ...options(), mode: "symlink", sourceDir }));
    writeSkill(join(root, "next/s"), "s");
    add(join(root, "source"));
    rmSync(join(root, CLAUDE, "s"), { recursive: true });
    symlinkSync("../../source/s", join(root, CLAUDE, "s"), "dir");
    add(join(root, "next"));
    expect(realpathSync(join(root, CLAUDE, "s"))).toBe(realpathSync(join(root, "next/s")));
  });
});
