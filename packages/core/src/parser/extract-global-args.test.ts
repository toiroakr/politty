import { describe, expect, it } from "vitest";
import { z } from "zod";
import { arg, extractFields, extractGlobalArgs } from "../index.js";

const globals = extractFields(
  z.object({
    json: arg(z.boolean().optional(), { alias: "j", description: "json", negation: true }),
    verbose: arg(z.boolean().optional(), { alias: "v", description: "verbose" }),
    profile: arg(z.string().optional(), { alias: "p", description: "profile" }),
    envFile: arg(z.string().optional(), { alias: "e", description: "env file" }),
  }),
);

describe("extractGlobalArgs (public)", () => {
  it("reads a bundle of short options whose last one takes the next token", () => {
    expect(extractGlobalArgs(["-je", ".env"], globals)).toEqual({ json: true, envFile: ".env" });
  });

  it("reads a short option with its value attached", () => {
    expect(extractGlobalArgs(["-pNAME", "deploy"], globals)).toEqual({ profile: "NAME" });
  });

  it("reads a bundle that ends in a value option, with the value in the next token", () => {
    expect(extractGlobalArgs(["-vp", "NAME", "deploy"], globals)).toEqual({
      verbose: true,
      profile: "NAME",
    });
  });

  it("reads a negation spelling of a boolean option", () => {
    expect(extractGlobalArgs(["--noJson", "deploy"], globals)).toEqual({ json: false });
  });

  it("reads options on either side of a command name", () => {
    expect(extractGlobalArgs(["--profile", "a", "deploy", "--verbose"], globals)).toEqual({
      profile: "a",
      verbose: true,
    });
  });

  it("does not read anything after --", () => {
    expect(extractGlobalArgs(["deploy", "--profile", "x", "--", "--json"], globals)).toEqual({
      profile: "x",
    });
  });

  it("leaves the options of the command itself alone", () => {
    expect(extractGlobalArgs(["deploy", "--limit", "5", "-pNAME"], globals)).toEqual({
      profile: "NAME",
    });
  });

  describe("the result is the raw parse of the tokens", () => {
    it("has no key for an option that is not given", () => {
      expect(extractGlobalArgs([], globals)).toEqual({});
    });

    it("keeps a value as the text it was written as", () => {
      const withNumber = extractFields(
        z.object({ port: arg(z.coerce.number().optional(), { description: "port" }) }),
      );
      expect(extractGlobalArgs(["--port", "5"], withNumber)).toEqual({ port: "5" });
    });

    it("gives true to an option that takes a value but is given none", () => {
      expect(extractGlobalArgs(["--profile"], globals)).toEqual({ profile: true });
      expect(extractGlobalArgs(["--profile", "--verbose"], globals)).toEqual({
        profile: true,
        verbose: true,
      });
    });

    it("normalizes an explicit boolean literal and nothing else", () => {
      expect(extractGlobalArgs(["--json=false"], globals)).toEqual({ json: false });
    });

    it("ignores a whole bundle that has a letter that is not a global option", () => {
      expect(extractGlobalArgs(["-xj"], globals)).toEqual({});
      expect(extractGlobalArgs(["-x", "-j"], globals)).toEqual({ json: true });
      expect(extractGlobalArgs(["-ex"], globals)).toEqual({ envFile: "x" });
    });

    it("lets the last of a repeated option win", () => {
      expect(extractGlobalArgs(["--profile=a", "-p", "b"], globals)).toEqual({ profile: "b" });
    });
  });

  it("reads a token that shares an alias with the command as the global option", () => {
    expect(extractGlobalArgs(["deploy", "-p", "8080"], globals)).toEqual({ profile: "8080" });
  });
});
