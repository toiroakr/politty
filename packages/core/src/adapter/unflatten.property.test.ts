import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { pathResolver, unflattenRecord } from "./unflatten.js";

const segment = fc.oneof(
  fc.string({ maxLength: 12 }).filter((key) => !key.includes(".")),
  fc.constantFrom("__proto__", "constructor", "prototype", "toString", ""),
);
const scalar = fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null));
const dot = pathResolver();

function flatten(value: Record<string, unknown>, prefix: string[] = []): [string, unknown][] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = [...prefix, key];
    return child !== null && typeof child === "object"
      ? flatten(child as Record<string, unknown>, path)
      : [[path.join("."), child] as [string, unknown]];
  });
}

describe("unflatten properties", () => {
  it("round-trips dotted records including keys inherited by ordinary objects", () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.array(segment, { minLength: 3, maxLength: 3 }).map((path) => path.join(".")),
          scalar,
          { maxKeys: 20 },
        ),
        (record) => {
          const result = unflattenRecord(record, dot);
          expect(result.issues).toBeUndefined();
          expect(Object.fromEntries(flatten(result.value!))).toEqual(record);
          expect(Object.getPrototypeOf(result.value)).toBe(Object.prototype);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("rejects a value/group collision regardless of insertion order", () => {
    fc.assert(
      fc.property(
        fc.array(segment, { minLength: 1, maxLength: 4 }),
        segment,
        scalar,
        (path, leaf, value) => {
          const parent = path.join(".");
          const child = [...path, leaf].join(".");
          const entries: [string, unknown][] = [
            [parent, value],
            [child, value],
          ];
          for (const ordered of [entries, [...entries].reverse()]) {
            const result = unflattenRecord(Object.fromEntries(ordered), dot);
            expect(result.value).toBeUndefined();
            expect(result.issues).toHaveLength(1);
            expect(result.issues![0]!.message).toContain("both a value and a group");
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
