import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseArgv } from "./argv-parser.js";

const value = fc.oneof(fc.string(), fc.constantFrom("", "--", "--help", "-1", "a=b=c", "日本語"));
const values = fc.array(value, { maxLength: 30 });

describe("argv parser properties", () => {
  it("preserves every token after -- without interpreting options", () => {
    fc.assert(
      fc.property(values, (rest) => {
        expect(
          parseArgv(["--verbose", "--", ...rest], {
            booleanFlags: new Set(["verbose"]),
          }),
        ).toEqual({ options: { verbose: true }, positionals: [], rest });
      }),
      { numRuns: 300 },
    );
  });

  it("preserves repeated inline values and their order through long and short aliases", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.boolean(), value), { minLength: 1, maxLength: 30 }),
        (entries) => {
          const argv = entries.map(([short, text]) => `${short ? "-t" : "--tag"}=${text}`);
          const before = [...argv];
          expect(
            parseArgv(argv, {
              aliasMap: new Map([["t", "tag"]]),
              arrayFlags: new Set(["tag"]),
              valueFlags: new Set(["tag"]),
              definedNames: new Set(["tag"]),
            }),
          ).toEqual({
            options: { tag: entries.map(([, text]) => text) },
            positionals: [],
            rest: [],
          });
          expect(argv).toEqual(before);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("reads separate and inline negative integers identically", () => {
    fc.assert(
      fc.property(fc.integer({ min: -2147483648, max: -1 }), (number) => {
        const text = String(number);
        const expected = { options: { count: text }, positionals: [], rest: [] };
        const options = { aliasMap: new Map([["c", "count"]]), valueFlags: new Set(["count"]) };
        for (const argv of [["--count", text], [`--count=${text}`], ["-c", text], [`-c${text}`]]) {
          expect(parseArgv(argv, options)).toEqual(expected);
        }
      }),
      { numRuns: 300 },
    );
  });
});
