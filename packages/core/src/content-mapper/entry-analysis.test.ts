import { afterAll, describe, expect, it } from "vitest";
import { API_PACKAGES, closeCorsa, loadCorsa } from "./corsa.js";
import { readEntryModule, readGlobalArgs, type CodeFragment } from "./entry-analysis.js";

const render = (code: CodeFragment): string =>
  code
    .map((piece) =>
      typeof piece === "string" ? piece : `<${piece.dynamic ? "dynamic " : ""}${piece.specifier}>`,
    )
    .join("");

afterAll(() => closeCorsa());

describe.each(API_PACKAGES)("readGlobalArgs with %s", (packageName) => {
  async function read(source: string) {
    const corsa = await loadCorsa(import.meta.dirname, packageName);
    if (!corsa) throw new Error(`${packageName} is not installed`);
    const lease = corsa.api.createSourceFile("/project/src/main.ts", source);
    try {
      return readGlobalArgs(corsa.ast, lease.sourceFile);
    } finally {
      lease.dispose();
    }
  }

  async function referenced(source: string) {
    const reference = await read(source);
    if (!reference) throw new Error("no globalArgs found");
    return {
      expression: reference.expression && render(reference.expression),
      imports: reference.imports.map((binding) => binding.local).sort(),
      declarations: reference.declarations.map(render),
    };
  }

  it("copies a schema declared in the entry and the imports it uses", async () => {
    expect(
      await referenced(`import { z } from "zod";
import { arg, defineCommand, runMain } from "politty";

/** The global options */
export const globalArgsSchema = z.object({
  verbose: arg(z.boolean().default(false), { alias: "v" }),
});
const cli = defineCommand({ name: "app" });
runMain(cli, { version: "1.0.0", globalArgs: globalArgsSchema });
`),
    ).toEqual({
      expression: "globalArgsSchema",
      imports: ["arg", "z"],
      declarations: [
        `export const globalArgsSchema = z.object({
  verbose: arg(z.boolean().default(false), { alias: "v" }),
});`,
      ],
    });
  });

  it("copies an inline expression and only the imports it references", async () => {
    expect(
      await referenced(`import { defineCommand, runMain } from "@politty/zod";
import { z } from "zod";
import { commonArgs } from "./shared/args";

void runMain(main, {
  version: packageJson.version,
  globalArgs: z.strictObject(commonArgs),
  setup: ({ agent }) => {
    console.log(agent);
  },
});
`),
    ).toEqual({
      expression: "z.strictObject(commonArgs)",
      imports: ["commonArgs", "z"],
      declarations: [],
    });
  });

  it("follows declarations transitively and copies only the declarator used", async () => {
    expect(
      (
        await referenced(`import { z } from "zod";
import { runMain } from "politty";
type Level = "debug" | "info";
export const verbose = z.boolean(), unused = 1;
export function shape() {
  return { verbose, level: z.custom<Level>() };
}
const schema = z.object(shape());
runMain(cli, { globalArgs: schema });
`)
      ).declarations,
    ).toEqual([
      `export type Level = "debug" | "info";`,
      "export const verbose = z.boolean();",
      `export function shape() {
  return { verbose, level: z.custom<Level>() };
}`,
      "export const schema = z.object(shape());",
    ]);
  });

  it("leaves out names the expression binds itself, members and object keys", async () => {
    expect(
      await referenced(`import { z } from "zod";
import { runMain } from "politty";
import { verbose, config, other } from "./names";
const value = 1;
runMain(cli, {
  globalArgs: z.object({ verbose, config: z.string(), other: [1].map((value) => value)[0] && z.number() }).describe(other.name),
});
`),
    ).toMatchObject({ imports: ["other", "verbose", "z"], declarations: [] });
  });

  it("keeps a name bound in one nested scope free everywhere else", async () => {
    expect(
      await referenced(`import { z } from "zod";
import { runMain } from "politty";
import { level } from "./level";
runMain(cli, {
  globalArgs: z.object({
    value: z.string().transform((z) => z.trim()),
    level: z.custom((value) => { const level = value; return level; }).default(level),
  }),
});
`),
    ).toMatchObject({ imports: ["level", "z"] });
  });

  it("scopes infer type parameters to the extends clause and true branch", async () => {
    expect(
      await referenced(`import { runMain } from "politty";
import type { Mode, Box } from "./types";
type Unbox<T> = T extends Box<infer Mode> ? Mode : Mode;
runMain(cli, { globalArgs: schemaOf<Unbox<Box<string>>>() });
`),
    ).toMatchObject({
      imports: ["Box", "Mode"],
      declarations: ["export type Unbox<T> = T extends Box<infer Mode> ? Mode : Mode;"],
    });
  });

  it("copies destructuring declarations once, in declarator order", async () => {
    expect(
      (
        await referenced(`import { z } from "zod";
import { runMain } from "politty";
const { boolean, object } = z, unrelated = 1;
const base = z.string(), schema = object({ base, verbose: boolean() });
runMain(cli, { globalArgs: schema });
`)
      ).declarations,
    ).toEqual([
      "export const { boolean, object } = z;",
      "export const base = z.string();",
      "export const schema = object({ base, verbose: boolean() });",
    ]);
  });

  it("keeps the module specifiers of import types and dynamic imports apart", async () => {
    expect(
      await referenced(`import { runMain } from "politty";
type Mode = import("./types.js").Mode;
runMain(cli, { globalArgs: schemaFor<Mode>(await import("./schema.js")) });
`),
    ).toMatchObject({
      expression: "schemaFor<Mode>(await import(<dynamic ./schema.js>))",
      declarations: ["export type Mode = import(<./types.js>).Mode;"],
    });
  });

  it("follows a chain of options aliases without a fixed limit", async () => {
    expect(
      (
        await referenced(`import { runMain } from "politty";
const a = { globalArgs: schema };
const b = a, c = b, d = c, e = d, f = e;
runMain(cli, f);
`)
      ).expression,
    ).toBe("schema");
    expect(
      await read(`import { runMain } from "politty";\nconst a = b, b = a;\nrunMain(cli, a);`),
    ).toBeUndefined();
    expect(
      await read(
        `import { runMain } from "politty";\nconst { options } = { globalArgs: wrong, options: {} };\nrunMain(cli, options);`,
      ),
    ).toBeUndefined();
  });

  it("reads globalArgs from an options object held in a variable", async () => {
    expect(
      (
        await referenced(`import { runMain } from "politty";
const options = { version: "1", globalArgs: schema } satisfies object;
runMain(cli, options);
`)
      ).expression,
    ).toBe("schema");
  });

  it("accepts shorthand properties, renamed imports and namespace imports", async () => {
    expect(
      (await referenced(`import { runMain as run } from "politty";\nrun(cli, { globalArgs });`))
        .expression,
    ).toBe("globalArgs");
    expect(
      (
        await referenced(
          `import * as politty from "politty";\nawait politty.runMain(cli, { "globalArgs": schema });`,
        )
      ).expression,
    ).toBe("schema");
  });

  it("finds the call inside blocks and copies type-only and attributed imports", async () => {
    const reference = await read(`import type { Shape } from "./types";
import { type Mode, runMain } from "politty";
import defaults from "./defaults.json" with { type: "json" };
if (import.meta.main) {
  runMain(cli, { globalArgs: z.object(defaults as Shape) as unknown as Mode });
}
`);
    expect(reference?.imports).toEqual([
      expect.objectContaining({ local: "Shape", typeOnly: true, specifier: "./types" }),
      expect.objectContaining({ local: "Mode", typeOnly: true, specifier: "politty" }),
      expect.objectContaining({
        local: "defaults",
        imported: "default",
        attributes: 'with { type: "json" }',
      }),
    ]);
  });

  it("returns the names globalArgs takes from an enclosing function or block, which cannot be copied", async () => {
    const reference = await read(`import { z } from "zod";
import { runMain } from "politty";
async function main(prefix: string) {
  const schema = z.object({ verbose: z.boolean() });
  await runMain(cli, { globalArgs: z.object({ ...schema.shape, prefix }) });
}
`);
    expect(reference?.unresolved).toEqual(["prefix", "schema"]);
    expect(reference?.declarations).toEqual([]);
  });

  it("treats a switch's case clauses as one scope and var as function-scoped", async () => {
    const fromCase = await read(`import { z } from "zod";
import { runMain } from "politty";
const schema = z.object({});
function main(mode: string) {
  switch (mode) {
    case "a":
      const schema = z.object({ a: z.string() });
      break;
    default:
      runMain(cli, { globalArgs: schema });
  }
}
`);
    expect(fromCase?.unresolved).toEqual(["schema"]);

    const fromVar = await read(`import { z } from "zod";
import { runMain } from "politty";
const schema = z.object({});
function main(flag: boolean) {
  if (flag) {
    var schema = z.object({ a: z.string() });
  }
  runMain(cli, { globalArgs: schema });
}
`);
    expect(fromVar?.unresolved).toEqual(["schema"]);
    expect(fromVar?.declarations).toEqual([]);
  });

  it("reports no unresolved name for top-level declarations and global types", async () => {
    const reference = await read(`import { z } from "zod";
import { runMain } from "politty";
const shape = { verbose: z.boolean() };
async function main() {
  await runMain(cli, { globalArgs: z.object(shape) as unknown as Record<string, string> });
}
`);
    expect(reference?.unresolved).toEqual([]);
  });

  it("reads a top-level options alias in its own scope, not the scope of the call", async () => {
    const reference = await read(`import { z } from "zod";
import { runMain } from "politty";
const options = { globalArgs: z.object({ verbose: z.boolean() }) };
function main(z: string) {
  runMain(cli, options);
}
`);
    expect(reference?.unresolved).toEqual([]);
    expect(reference?.imports.map((binding) => binding.local)).toEqual(["z"]);
  });

  it("does not follow an options name a function binds to the top-level declaration of the same name", async () => {
    expect(
      await read(`import { runMain } from "politty";
const options = { globalArgs: wrong };
function main(options: object) {
  runMain(cli, options);
}
`),
    ).toBeUndefined();
  });

  it("does not count the qualifier of an import type as a reference to an entry name", async () => {
    const reference = await read(`import type { Mode } from "./types";
import { runMain } from "politty";
type Other = import("./other.js").Mode;
runMain(cli, { globalArgs: schemaOf<Other>() });
`);
    expect(reference?.imports).toEqual([]);
    expect(reference?.declarations.map(render)).toEqual([
      "export type Other = import(<./other.js>).Mode;",
    ]);
  });

  it("reads a globalArgs followed by a method or accessor that has another name", async () => {
    expect(
      (
        await referenced(
          `import { runMain } from "politty";\nrunMain(cli, { globalArgs: a, verbose() {}, get quiet() { return 1; } });`,
        )
      ).expression,
    ).toBe("a");
  });

  it("ignores a globalArgs a later computed key or accessor may override", async () => {
    expect(
      await read(`import { runMain } from "politty";\nrunMain(cli, { globalArgs: a, [key]: b });`),
    ).toBeUndefined();
    expect(
      await read(
        `import { runMain } from "politty";\nrunMain(cli, { globalArgs: a, get globalArgs() { return b; } });`,
      ),
    ).toBeUndefined();
    expect(
      await read(`import { runMain } from "politty";\nrunMain(cli, { [key]: b, globalArgs: a });`),
    ).toBeUndefined();
  });

  it("ignores a globalArgs a later spread may override, and calls it cannot attribute to runMain", async () => {
    expect(
      await read(
        `import { runMain } from "politty";\nrunMain(cli, { globalArgs: schema, ...rest });`,
      ),
    ).toBeUndefined();
    expect(await read(`runMain(cli, { globalArgs: schema });`)).toBeUndefined();
    expect(
      await read(`import type { runMain } from "politty";\nrunMain(cli, { globalArgs: schema });`),
    ).toBeUndefined();
    expect(
      await read(
        `import { runMain } from "politty";\nother.runMain(cli, { globalArgs: schema });\nrunMain(cli);`,
      ),
    ).toBeUndefined();
  });
});

describe.each(API_PACKAGES)("readEntryModule with %s", (packageName) => {
  async function reading(source: string) {
    const corsa = await loadCorsa(import.meta.dirname, packageName);
    if (!corsa) throw new Error(`${packageName} is not installed`);
    const lease = corsa.api.createSourceFile("/project/src/main.ts", source);
    try {
      return readEntryModule(corsa.ast, lease.sourceFile);
    } finally {
      lease.dispose();
    }
  }

  const IMPORT = `import { runMain } from "politty";\n`;

  it("reports a runMain call that sets neither globalArgs nor deps as nothing to derive", async () => {
    expect((await reading(`${IMPORT}runMain(cli);`)).kind).toBe("empty");
    expect((await reading(`${IMPORT}runMain(cli, {});`)).kind).toBe("empty");
    expect((await reading(`${IMPORT}runMain(cli, undefined);`)).kind).toBe("empty");
    expect((await reading(`${IMPORT}runMain(cli, { displayErrors: false });`)).kind).toBe("empty");
    expect(
      (await reading(`${IMPORT}const options = { debug: true };\nrunMain(cli, options);`)).kind,
    ).toBe("empty");
  });

  it("reports an entry without a runMain call, or whose runMain it cannot attribute", async () => {
    expect((await reading(`const x = 1;`)).kind).toBe("no-run-main");
    expect((await reading(`runMain(cli, { deps });`)).kind).toBe("no-run-main");
    expect(
      (await reading(`import type { runMain } from "politty";\nrunMain(cli, { deps });`)).kind,
    ).toBe("no-run-main");
    expect((await reading(`${IMPORT}other.runMain(cli, { deps });`)).kind).toBe("no-run-main");
  });

  it("reports options that may hide globalArgs or deps as unreadable", async () => {
    expect((await reading(`${IMPORT}runMain(cli, { ...rest });`)).kind).toBe("unreadable");
    expect((await reading(`${IMPORT}runMain(cli, { deps, ...rest });`)).kind).toBe("unreadable");
    expect((await reading(`${IMPORT}runMain(cli, { globalArgs: a, ...rest });`)).kind).toBe(
      "unreadable",
    );
    expect((await reading(`${IMPORT}runMain(cli, { ...base, deps });`)).kind).toBe("unreadable");
    expect((await reading(`${IMPORT}runMain(cli, { ...base, globalArgs: a });`)).kind).toBe(
      "unreadable",
    );
    expect((await reading(`${IMPORT}runMain(cli, { [key]: b });`)).kind).toBe("unreadable");
    expect((await reading(`${IMPORT}runMain(cli, { get deps() { return d; } });`)).kind).toBe(
      "unreadable",
    );
    expect((await reading(`${IMPORT}runMain(cli, options);`)).kind).toBe("unreadable");
    expect((await reading(`${IMPORT}runMain(...args);`)).kind).toBe("unreadable");
    expect(
      (
        await reading(
          `${IMPORT}import { options as undefined } from "./options.js";\nrunMain(cli, undefined);`,
        )
      ).kind,
    ).toBe("unreadable");
    expect((await reading(`${IMPORT}runMain(cli, ...rest);`)).kind).toBe("unreadable");
    expect((await reading(`${IMPORT}function main(options) { runMain(cli, options); }`)).kind).toBe(
      "unreadable",
    );
  });

  it("counts the first call that sets globalArgs or deps, and skips an unreadable call before it", async () => {
    const found = await reading(
      `${IMPORT}runMain(cli, { ...rest });\nrunMain(cli, { deps: realDeps });`,
    );
    expect(found.kind).toBe("found");
    const empty = await reading(`${IMPORT}runMain(cli, {});\nrunMain(cli, { ...rest });`);
    expect(empty.kind).toBe("unreadable");
  });

  it("reads deps like globalArgs: inline, shorthand, and from an options object held in a variable", async () => {
    for (const [source, expression] of [
      [`${IMPORT}runMain(cli, { deps: realDeps });`, "realDeps"],
      [`${IMPORT}const deps = realDeps;\nrunMain(cli, { deps });`, "deps"],
      [`${IMPORT}const options = { deps: createDeps() };\nrunMain(cli, options);`, "createDeps()"],
    ] as const) {
      const result = await reading(source);
      if (result.kind !== "found") throw new Error(`${source} is ${result.kind}`);
      expect(result.reference.expression).toBeUndefined();
      expect(result.reference.deps && render(result.reference.deps)).toBe(expression);
    }
  });

  it("reads globalArgs and deps from the same call, and copies what both reference once", async () => {
    const result = await reading(`import { z } from "zod";
import { runMain } from "politty";
import { realDeps } from "./deps";
const schema = z.object({});
runMain(cli, { globalArgs: schema, deps: realDeps });`);
    if (result.kind !== "found") throw new Error(result.kind);
    expect(render(result.reference.expression!)).toBe("schema");
    expect(render(result.reference.deps!)).toBe("realDeps");
    expect(result.reference.imports.map((binding) => binding.local).sort()).toEqual([
      "realDeps",
      "z",
    ]);
    expect(result.reference.declarations.map(render)).toEqual([
      "export const schema = z.object({});",
    ]);
  });

  it("returns the names deps takes from an enclosing function, which cannot be copied", async () => {
    const result = await reading(`${IMPORT}function main() {
  const deps = createDeps();
  runMain(cli, { deps });
}`);
    if (result.kind !== "found") throw new Error(result.kind);
    expect(result.reference.unresolved).toEqual(["deps"]);
  });
});
