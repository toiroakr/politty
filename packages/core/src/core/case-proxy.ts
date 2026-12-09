import type { WithCaseVariants } from "./case-types.js";
import { toCamelCase, toKebabCase } from "./schema-extractor.js";

/**
 * Wrap an args object with a Proxy that allows dual-case access.
 *
 * Given `{ "my-option": "value" }`, both `obj["my-option"]` and `obj.myOption`
 * will return `"value"`.
 *
 * - `Object.keys()`, `JSON.stringify()`, and spread return only the original keys.
 * - The `in` operator detects both case variants.
 */
export function createDualCaseProxy<T extends Record<string, unknown>>(
  obj: T,
): WithCaseVariants<T> {
  return new Proxy(obj, {
    get(target, prop, receiver) {
      if (typeof prop === "string") {
        if (Object.hasOwn(target, prop)) return Reflect.get(target, prop, receiver);
        const camel = toCamelCase(prop);
        if (camel !== prop && Object.hasOwn(target, camel))
          return Reflect.get(target, camel, receiver);
        const kebab = toKebabCase(prop);
        if (kebab !== prop && Object.hasOwn(target, kebab))
          return Reflect.get(target, kebab, receiver);
      }
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      if (typeof prop === "string") {
        if (Object.hasOwn(target, prop)) return true;
        const camel = toCamelCase(prop);
        if (camel !== prop && Object.hasOwn(target, camel)) return true;
        const kebab = toKebabCase(prop);
        if (kebab !== prop && Object.hasOwn(target, kebab)) return true;
      }
      return Reflect.has(target, prop);
    },
  }) as WithCaseVariants<T>;
}
