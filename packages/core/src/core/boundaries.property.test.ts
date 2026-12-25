import * as fc from "fast-check";
import { execFileSync, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { CompletionDirective } from "../completion/dynamic/candidate-generator.js";
import { formatForShell } from "../completion/dynamic/shell-formatter.js";
import { ansiC, shSingleQuote } from "../completion/shell-shared.js";
import { parseArgv } from "../parser/argv-parser.js";
import { getLongOptionName, resolveLongOption } from "../parser/long-option-resolver.js";
import { createDualCaseProxy } from "./case-proxy.js";
import { toCamelCase, toKebabCase } from "./schema-extractor.js";

const hasBash = spawnSync("bash", ["--version"], { stdio: "ignore" }).status === 0;

const word = fc
  .array(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz"), { minLength: 2, maxLength: 10 })
  .map((chars) => chars.join(""));
const words = fc.array(word, { minLength: 2, maxLength: 5 });
const field = words.map((parts) => parts.join("-"));

describe("CLI boundary properties", () => {
  it("round-trips canonical case variants without changing enumerated keys or values", () => {
    fc.assert(
      fc.property(words, fc.jsonValue(), (parts, value) => {
        const kebab = parts.join("-");
        const camel =
          parts[0] +
          parts
            .slice(1)
            .map((part) => part[0]!.toUpperCase() + part.slice(1))
            .join("");
        expect(toCamelCase(kebab)).toBe(camel);
        expect(toKebabCase(camel)).toBe(kebab);
        for (const key of [camel, kebab]) {
          const original = { [key]: value };
          const proxy = createDualCaseProxy(original);
          expect(proxy[camel]).toBe(value);
          expect(proxy[kebab]).toBe(value);
          expect(camel in proxy && kebab in proxy).toBe(true);
          expect(Object.keys(proxy)).toEqual([key]);
          expect({ ...proxy }).toEqual(original);
          expect(JSON.stringify(proxy)).toBe(JSON.stringify(original));
        }
      }),
      {
        numRuns: 300,
        examples: [
          [["to", "string"], "expected"],
          [["has", "own", "property"], false],
        ],
      },
    );
  });

  it("keeps the last scalar value across repeated aliases", () => {
    fc.assert(
      fc.property(field, fc.array(fc.string(), { minLength: 1, maxLength: 20 }), (name, values) => {
        const argv = values.map((value, index) => `${index % 2 ? "-v" : `--${name}`}=${value}`);
        const result = parseArgv(argv, {
          aliasMap: new Map([["v", name]]),
          valueFlags: new Set([name]),
          definedNames: new Set([name]),
        });
        expect(result).toEqual({ options: { [name]: values.at(-1) }, positionals: [], rest: [] });
      }),
      { numRuns: 300 },
    );
  });

  it("resolves boolean negation and respects literal names and disabled negation", () => {
    fc.assert(
      fc.property(field, fc.boolean(), fc.boolean(), (name, literal, disabled) => {
        const lookup = {
          aliasMap: new Map<string, string>(),
          booleanFlags: new Set([name]),
          definedNames: new Set(literal ? [name, `no-${name}`] : [name]),
          negationMap: new Map<string, string>(),
          defaultNegationDisabledFields: new Set(disabled ? [name] : []),
        };
        const result = resolveLongOption(`--no-${name}`, lookup);
        expect(result.isNegated).toBe(!literal && !disabled);
        expect(result.isSuppressedNegation).toBe(!literal && disabled);
        expect(getLongOptionName(`--${name}=a=b=c`)).toBe(name);
        expect(resolveLongOption(`--no-${name}=false`, lookup).isNegated).toBe(false);
      }),
      { numRuns: 300 },
    );
  });

  it.skipIf(!hasBash)(
    "quotes shell literals without executing expansions or changing Unicode",
    () => {
      const value = fc
        .array(
          fc.constantFrom(
            "a",
            "'",
            '"',
            "\\",
            "$HOME",
            "$(printf unsafe)",
            "`printf unsafe`",
            "\n",
            "\t",
            "中",
            "😀",
          ),
          { maxLength: 15 },
        )
        .map((parts) => parts.join(""));
      fc.assert(
        fc.property(value, (text) => {
          for (const quote of [ansiC, shSingleQuote]) {
            const output = execFileSync("bash", ["--noprofile", "--norc"], {
              input: `printf '%s' ${quote(text)}`,
              encoding: "utf8",
            });
            expect(output).toBe(text);
          }
        }),
        { numRuns: 50 },
      );
    },
  );

  it("filters bash candidates by prefix and preserves metadata as the last line", () => {
    fc.assert(
      fc.property(fc.array(word, { maxLength: 20 }), word, (values, prefix) => {
        const candidates = [...values, prefix, `${prefix}tail`].map((value) => ({ value }));
        const result = {
          candidates,
          directive: CompletionDirective.FilterPrefix,
          fileExtensions: ["ts", "json"],
        };
        const output = formatForShell(result, {
          shell: "bash",
          currentWord: prefix,
          inlinePrefix: "--value=",
        }).split("\n");
        expect(output.pop()).toBe(`:${CompletionDirective.FilterPrefix}\t@ext:ts,json`);
        expect(output).toEqual(
          candidates
            .filter((candidate) => candidate.value.startsWith(prefix))
            .map((candidate) => `--value=${candidate.value}`),
        );
      }),
      { numRuns: 300 },
    );
  });

  it("preserves candidate order and descriptions in fish output", () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ value: word, description: word }), { maxLength: 20 }),
        (candidates) => {
          const output = formatForShell(
            { candidates, directive: 0 },
            { shell: "fish", currentWord: "" },
          ).split("\n");
          expect(output.pop()).toBe(":0");
          expect(output.map((line) => line.split("\t"))).toEqual(
            candidates.map((candidate) => [candidate.value, candidate.description]),
          );
        },
      ),
      { numRuns: 300 },
    );
  });
});

it("keeps completion records isolated from values and descriptions with delimiters", () => {
  const fragment = fc
    .array(fc.constantFrom("a", "中", "\n", "\r", "\t", "\0"), { maxLength: 15 })
    .map((parts) => parts.join(""));
  fc.assert(
    fc.property(fragment, fragment, (value, description) => {
      for (const shell of ["bash", "zsh", "fish"] as const) {
        const output = formatForShell(
          {
            candidates: [
              { value, description },
              { value: "safe", description: "first\nsecond\tthird" },
            ],
            directive: 0,
          },
          { shell, currentWord: "" },
        ).split("\n");
        expect(output.pop()).toBe(":0");
        const accepted = !["\n", "\r", "\t", "\0"].some((char) => value.includes(char));
        expect(output.length).toBe(accepted ? 2 : 1);
        if (shell === "fish") expect(output.at(-1)).toBe("safe\tfirst second third");
        if (shell === "zsh") expect(output.at(-1)).toBe("safe:first second third");
        if (shell === "bash") expect(output.at(-1)).toBe("safe");
      }
    }),
    {
      numRuns: 100,
      examples: [
        ["bad\n:8", "desc"],
        ["bad\tvalue", "desc"],
      ],
    },
  );
});

it("keeps completion metadata on the directive line", () => {
  for (const shell of ["bash", "zsh", "fish"] as const) {
    const output = formatForShell(
      {
        candidates: [{ value: "safe" }],
        directive: 0,
        fileExtensions: ["ts", "bad\n:8", "bad,js"],
        fileMatchers: ["*.json", "bad\t@ext:js"],
      },
      { shell, currentWord: "" },
    );
    expect(output).toBe("safe\n:0\t@ext:ts\t@matcher:*.json");
  }
});
