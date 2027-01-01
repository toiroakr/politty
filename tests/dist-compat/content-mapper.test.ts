/**
 * End-to-end tests of the content mapper the built packages ship: a real
 * `tsc` (TypeScript 7.1) and a real `tsrs` type-check a project whose
 * commands read global options typed only by the `runMain` call.
 *
 * The dist is built once for the whole project in `global-setup.ts`.
 */

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const coreModules = path.join(rootDir, "packages/core/node_modules");

const COMPILERS = {
  typescript: "typescript/bin/tsc",
  tsrs: "tsrs/bin/tsrs",
} as const;

const PACKAGES = {
  "@politty/zod": { dir: "packages/zod", schemaLibrary: "zod", schemas: "zod" },
  politty: { dir: "packages/politty", schemaLibrary: "zod", schemas: "zod" },
  "@politty/valibot": { dir: "packages/valibot", schemaLibrary: "valibot", schemas: "valibot" },
  "@politty/standard": { dir: "packages/standard", schemaLibrary: "zod", schemas: "zod" },
  "@politty/zod-mini": { dir: "packages/zod-mini", schemaLibrary: "zod", schemas: "zod-mini" },
} as const;

type PackageName = keyof typeof PACKAGES;

const GLOBAL_ARGS: Record<string, string> = {
  zod: `z.object({ verbose: arg(z.boolean().default(false), { alias: "v" }), profile: z.string().optional() })`,
  valibot: `v.object({ verbose: arg(v.optional(v.boolean(), false), { alias: "v" }), profile: v.optional(v.string()) })`,
  "zod-mini": `z.object({ verbose: arg(z._default(z.boolean(), false), { alias: "v" }), profile: z.optional(z.string()) })`,
};

const SCHEMA_IMPORT: Record<string, string> = {
  zod: `import { z } from "zod";`,
  valibot: `import * as v from "valibot";`,
  "zod-mini": `import * as z from "zod/mini";`,
};

const fixtures: string[] = [];

afterEach(() => {
  for (const dir of fixtures.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function link(dir: string, name: string, target: string): void {
  const linkPath = path.join(dir, "node_modules", name);
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(fs.realpathSync(target), linkPath, "dir");
}

function write(dir: string, relative: string, content: string): void {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function createFixture(packageName: PackageName): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "politty-content-mapper-")));
  fixtures.push(dir);
  const { dir: packageDir, schemaLibrary } = PACKAGES[packageName];
  link(dir, packageName, path.join(rootDir, packageDir));
  link(dir, schemaLibrary, path.join(rootDir, packageDir, "node_modules", schemaLibrary));
  for (const compiler of Object.keys(COMPILERS)) {
    link(dir, compiler, path.join(coreModules, compiler));
  }
  return dir;
}

function createConfiguredProject(
  packageName: PackageName,
  options: Record<string, unknown> | undefined,
  extensions?: string[],
): string {
  const dir = createFixture(packageName);
  write(
    dir,
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        types: [],
        noUnusedLocals: true,
        verbatimModuleSyntax: true,
      },
      include: ["src/**/*.ts"],
      contentMappers: [
        { package: packageName, ...(extensions && { extensions }), ...(options && { options }) },
      ],
    }),
  );
  return dir;
}

function createProject(
  packageName: PackageName,
  options: Record<string, unknown> | undefined,
  verboseType = "boolean",
  extensions?: string[],
): string {
  const dir = createConfiguredProject(packageName, options, extensions);
  const { schemas } = PACKAGES[packageName];
  write(
    dir,
    "src/main.ts",
    `${SCHEMA_IMPORT[schemas]}
import { arg, defineCommand, runMain } from "${packageName}";
import { build } from "./commands/build.js";

const cli = defineCommand({ name: "app", subCommands: { build } });
void runMain(cli, { globalArgs: ${GLOBAL_ARGS[schemas]} });
`,
  );
  write(
    dir,
    "src/commands/build.ts",
    `import { defineCommand } from "${packageName}";

export const build = defineCommand({
  name: "build",
  run: (args) => {
    const verbose: ${verboseType} = args.verbose;
    const profile: string | undefined = args.profile;
    return [verbose, profile];
  },
});
`,
  );
  return dir;
}

function typeCheck(compiler: keyof typeof COMPILERS, dir: string, mode: "-p" | "-b" = "-p") {
  const result = spawnSync(
    process.execPath,
    [path.join(dir, "node_modules", COMPILERS[compiler]), mode, dir, "--runExternalCode"],
    { cwd: dir, encoding: "utf8", timeout: 60_000 },
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe.each(Object.keys(COMPILERS) as (keyof typeof COMPILERS)[])(
  "content mapper under %s",
  (compiler) => {
    it.each(Object.keys(PACKAGES) as PackageName[])(
      "types the global options of %s from runMain",
      (packageName) => {
        const ok = typeCheck(compiler, createProject(packageName, { entry: "./src/main.ts" }));
        expect(ok).toEqual({ status: 0, output: "" });

        const wrong = typeCheck(
          compiler,
          createProject(packageName, { entry: "./src/main.ts" }, "string"),
        );
        expect(wrong.status).not.toBe(0);
        expect(wrong.output).toContain("src/commands/build.ts");
        expect(wrong.output).toMatch(/Type 'boolean' is not assignable to type 'string'/);
      },
    );

    it("accepts a tsconfig that lists the extensions itself", () => {
      const check = (verboseType: string) =>
        typeCheck(
          compiler,
          createProject("politty", { entry: "./src/main.ts" }, verboseType, [".politty"]),
        );
      expect(check("boolean")).toEqual({ status: 0, output: "" });
      expect(check("string").output).toMatch(/Type 'boolean' is not assignable to type 'string'/);
    });

    it("isolates global args and deps for two bins and checks shared commands under both", () => {
      const dir = createFixture("politty");
      write(
        dir,
        "package.json",
        JSON.stringify({
          type: "module",
          bin: { build: "./dist/build.js", deploy: "./dist/deploy.js" },
        }),
      );
      write(
        dir,
        "tsconfig.json",
        JSON.stringify({
          files: [],
          references: [{ path: "./src/build" }, { path: "./src/deploy" }],
        }),
      );
      write(
        dir,
        "tsconfig.base.json",
        JSON.stringify({
          compilerOptions: {
            strict: true,
            module: "NodeNext",
            composite: true,
            rootDir: "./src",
            noEmit: true,
          },
        }),
      );
      for (const [bin, option, type, dep] of [
        ["build", "verbose", "boolean", "db"],
        ["deploy", "config", "string", "api"],
      ]) {
        write(
          dir,
          `src/${bin}/tsconfig.json`,
          JSON.stringify({
            extends: "../../tsconfig.base.json",
            contentMappers: [{ package: "politty", options: { entry: "./main.ts" } }],
            include: ["./**/*.ts", "../shared/**/*.ts"],
          }),
        );
        write(
          dir,
          `src/${bin}/main.ts`,
          `import { runMain } from "politty";
import { z } from "zod";
import { command } from "./command.js";

void runMain(command, {
  globalArgs: z.object({ ${option}: z.${type}() }),
  deps: { ${dep}: 1 },
});
`,
        );
        write(
          dir,
          `src/${bin}/command.ts`,
          `import { defineCommand } from "politty";

export const command = defineCommand({
  name: "${bin}",
  run(args) {
    const option: ${type} = args.${option};
    const dep: number | undefined = args.$deps?.${dep};
  },
});
`,
        );
      }
      expect(typeCheck(compiler, dir, "-b")).toEqual({ status: 0, output: "" });

      write(
        dir,
        "src/shared/list.ts",
        `import { defineCommand } from "politty";

defineCommand({
  name: "list",
  run(args) {
    if (args.verbose) return args.$deps?.db;
    if (args.config) return args.$deps?.api;
  },
});
`,
      );
      const result = typeCheck(compiler, dir, "-b");
      expect(result.status).not.toBe(0);
      for (const key of ["verbose", "config", "db", "api"]) {
        expect(result.output).toContain(`Property '${key}' does not exist`);
      }
    });

    it("types a union of global option shapes as one object", () => {
      const dir = createProject("@politty/zod", { entry: "./src/main.ts" });
      write(
        dir,
        "src/main.ts",
        `import { z } from "zod";
import { defineCommand, runMain } from "@politty/zod";
import { build } from "./commands/build.js";

const cli = defineCommand({ name: "app", subCommands: { build } });
void runMain(cli, {
  globalArgs: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("local"), path: z.string(), profile: z.string().optional() }),
    z.object({ mode: z.literal("remote"), url: z.string(), profile: z.string().optional() }),
  ]),
});
`,
      );
      write(
        dir,
        "src/commands/build.ts",
        `import { defineCommand } from "@politty/zod";

export const build = defineCommand({
  name: "build",
  run: (args) => {
    const mode: "local" | "remote" = args.mode;
    const location: string | undefined = args.path ?? args.url;
    const profileIsOptional: {} extends Pick<typeof args, "profile"> ? true : false = true;
    const modeIsRequired: {} extends Pick<typeof args, "mode"> ? false : true = true;
    return [mode, location, profileIsOptional, modeIsRequired];
  },
});
`,
      );
      expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
    });

    it("copies a partly used destructuring without unused locals", () => {
      const dir = createProject("@politty/zod", { entry: "./src/main.ts" });
      write(
        dir,
        "src/main.ts",
        `import { z } from "zod";
import { defineCommand, runMain } from "@politty/zod";
import { build } from "./commands/build.js";

const { object, boolean, string } = z;
const cli = defineCommand({
  name: "app",
  args: object({ name: string().optional() }),
  subCommands: { build },
});
void runMain(cli, {
  globalArgs: object({ verbose: boolean().default(false), profile: z.string().optional() }),
});
`,
      );
      expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
    });

    it("reads the entry with the API package named by the compiler option", () => {
      const other = compiler === "typescript" ? "tsrs" : "typescript";
      const dir = createProject("@politty/zod", { entry: "./src/main.ts", compiler: other });
      expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
    });

    it("reports a globalArgs that uses a declaration from inside a function", () => {
      const dir = createProject("@politty/zod", { entry: "./src/main.ts" });
      write(
        dir,
        "src/main.ts",
        `import { z } from "zod";
import { defineCommand, runMain } from "@politty/zod";

const cli = defineCommand({ name: "app" });
async function main() {
  const schema = z.object({ verbose: z.boolean().default(false) });
  await runMain(cli, { globalArgs: schema });
}
void main();
`,
      );
      const result = typeCheck(compiler, dir);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain("which is declared inside a function or block");
      expect(result.output).toContain(path.join("src", "main.ts"));
      expect(result.output).not.toContain("Cannot find name 'schema'");
    });

    describe("deps", () => {
      const DEPS = `export const realDeps = { fetchUser: async (id: string) => ({ name: "user" + id }) };\n`;
      const MAIN = (options: string) => `import { defineCommand, runMain } from "@politty/zod";
import { realDeps } from "./deps.js";
import { show } from "./commands/show.js";

const cli = defineCommand({ name: "app", subCommands: { show } });
void runMain(cli, ${options});
`;
      const SHOW = (body: string) => `import { defineCommand } from "@politty/zod";

export const show = defineCommand({
  name: "show",
  run: async (args) => {
    ${body}
  },
});
`;
      function depsProject(options: string, body: string, deps = DEPS) {
        const dir = createConfiguredProject("@politty/zod", { entry: "./src/main.ts" });
        write(dir, "src/deps.ts", deps);
        write(dir, "src/main.ts", MAIN(options));
        write(dir, "src/commands/show.ts", SHOW(body));
        return dir;
      }

      it("types args.$deps from the deps runMain gets, with no globalArgs and no Deps declaration", () => {
        const body = `const user = await args.$deps?.fetchUser("1");\n    return user?.name;`;
        expect(typeCheck(compiler, depsProject("{ deps: realDeps }", body))).toEqual({
          status: 0,
          output: "",
        });

        const wrong = typeCheck(
          compiler,
          depsProject("{ deps: realDeps }", `return args.$deps?.missing;`),
        );
        expect(wrong.status).not.toBe(0);
        expect(wrong.output).toContain("src/commands/show.ts");
        expect(wrong.output).toMatch(/Property 'missing' does not exist on type 'Deps'/);
      });

      it("types globalArgs and deps from the same runMain call", () => {
        const dir = depsProject(
          `{ globalArgs: z.object({ verbose: z.boolean().default(false) }), deps: realDeps }`,
          `const verbose: boolean = args.verbose;\n    return [verbose, await args.$deps?.fetchUser("1")];`,
        );
        write(
          dir,
          "src/main.ts",
          `import { z } from "zod";\n${MAIN(
            `{ globalArgs: z.object({ verbose: z.boolean().default(false) }), deps: realDeps }`,
          )}`,
        );
        expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
      });

      it("does not report a runMain call that sets neither globalArgs nor deps", () => {
        const dir = depsProject("{}", `return args;`);
        write(
          dir,
          "src/main.ts",
          MAIN("{}").replace(`import { realDeps } from "./deps.js";\n`, ""),
        );
        expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
      });

      it("extends nothing for a deps that is not an object type, so only the call that passes it fails", () => {
        const dir = depsProject(
          "{ deps: realDeps }",
          `return args.$deps;`,
          `export const realDeps: unknown = { fetchUser: async (id: string) => ({ name: id }) };\n`,
        );
        const result = typeCheck(compiler, dir);
        expect(result.output).not.toContain("TS2312");
        expect(result.output).not.toContain("global-args.politty");
        expect(result.output).toMatch(/src\/main\.ts.*'unknown' is not assignable to type 'Deps/);
      });

      it("types args.$deps?.x for a deps that may be undefined", () => {
        const dir = depsProject(
          "{ deps: realDeps }",
          `const user = await args.$deps?.fetchUser("1");\n    return user?.name;`,
          `const enabled = Math.random() > 0.5;
export const realDeps = enabled ? { fetchUser: async (id: string) => ({ name: id }) } : undefined;\n`,
        );
        expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
      });

      it("makes one object type of a deps that is a union", () => {
        const dir = depsProject(
          "{ deps: realDeps }",
          `const user = await args.$deps?.fetchUser("1");\n    return user;`,
          `type A = { fetchUser: (id: string) => Promise<string>; a: number };
type B = { fetchUser: (id: string) => Promise<string>; b: string };
export const realDeps = (Math.random() > 0.5 ? { fetchUser: async (id: string) => id, a: 1 } : { fetchUser: async (id: string) => id, b: "x" }) as A | B;\n`,
        );
        expect(typeCheck(compiler, dir)).toEqual({ status: 0, output: "" });
      });

      it("reports a deps hidden by a later spread", () => {
        const result = typeCheck(
          compiler,
          depsProject("{ deps: realDeps, ...rest }", `return args;`),
        );
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("cannot read");
        expect(result.output).toContain(path.join("src", "main.ts"));
      });

      it("reports a deps that uses a declaration from inside a function", () => {
        const dir = depsProject("{ deps: realDeps }", `return args;`);
        write(
          dir,
          "src/main.ts",
          `import { defineCommand, runMain } from "@politty/zod";
import { createDeps } from "./deps.js";
const cli = defineCommand({ name: "app" });
async function main() {
  const deps = createDeps();
  await runMain(cli, { deps });
}
void main();
`,
        );
        write(dir, "src/deps.ts", `export const createDeps = () => ({});\n`);
        const result = typeCheck(compiler, dir);
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("which is declared inside a function or block");
      });

      it("reports an entry that has no runMain call", () => {
        const dir = depsProject("{ deps: realDeps }", `return args;`);
        write(dir, "src/main.ts", `export const nothing = 1;\n`);
        const result = typeCheck(compiler, dir);
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("has no runMain call");
      });
    });

    it("reports a missing entry option", () => {
      const result = typeCheck(compiler, createProject("@politty/zod", undefined));
      expect(result.status).not.toBe(0);
      expect(result.output).toContain(`global-args.politty`);
      expect(result.output).toContain(`needs the "entry" option`);
    });
  },
);
