import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectImports } from "../resources/imports.mjs";

describe("detectImports", () => {
  it("static import default", () => {
    assert.deepEqual(detectImports(`import express from "express"`), ["express"]);
  });

  it("named import", () => {
    assert.deepEqual(detectImports(`import { readFile } from "fs-extra"`), ["fs-extra"]);
  });

  it("bare side-effect import", () => {
    assert.deepEqual(detectImports(`import "dotenv/config"`), ["dotenv"]);
  });

  it("export * from", () => {
    assert.deepEqual(detectImports(`export * from "lodash"`), ["lodash"]);
  });

  it("export named from", () => {
    assert.deepEqual(detectImports(`export { join } from "path-extra"`), ["path-extra"]);
  });

  it("literal dynamic import", () => {
    assert.deepEqual(detectImports(`const m = import("chalk")`), ["chalk"]);
  });

  it("require()", () => {
    assert.deepEqual(detectImports(`const x = require("axios")`), ["axios"]);
  });

  it("scoped package root", () => {
    assert.deepEqual(detectImports(`import x from "@scope/pkg"`), ["@scope/pkg"]);
  });

  it("scoped package with subpath", () => {
    assert.deepEqual(detectImports(`import x from "@scope/pkg/sub/deep"`), ["@scope/pkg"]);
  });

  it("unscoped package with subpath", () => {
    assert.deepEqual(detectImports(`import x from "pkg/sub"`), ["pkg"]);
  });

  it("skips node: builtins", () => {
    assert.deepEqual(detectImports(`import fs from "node:fs"`), []);
  });

  it("skips bare builtins", () => {
    assert.deepEqual(detectImports(`import path from "path"`), []);
  });

  it("skips relative paths", () => {
    assert.deepEqual(detectImports(`import x from "./local"`), []);
  });

  it("skips parent-relative paths", () => {
    assert.deepEqual(detectImports(`import x from "../sibling"`), []);
  });

  it("skips absolute paths", () => {
    assert.deepEqual(detectImports(`import x from "/opt/lib"`), []);
  });

  it("skips http URLs", () => {
    assert.deepEqual(detectImports(`import x from "https://cdn.io/lib.js"`), []);
  });

  it("strips block comments", () => {
    assert.deepEqual(detectImports(`/* import x from "ghost" */ import real from "lodash"`), ["lodash"]);
  });

  it("strips line comments", () => {
    assert.deepEqual(detectImports(`// import x from "ghost"\nimport real from "chalk"`), ["chalk"]);
  });

  it("preserves // inside http string in comment", () => {
    assert.deepEqual(
      detectImports(`// see https://example.com\nimport real from "axios"`),
      ["axios"]
    );
  });

  it("preserves quoted strings containing comment-like text", () => {
    assert.deepEqual(
      detectImports(`import x from "pkg"; const s = "/* not a comment */"`),
      ["pkg"]
    );
  });

  it("returns sorted unique packages", () => {
    const code = `
      import b from "zod";
      import a from "chalk";
      import c from "zod";
      import d from "axios";
    `;
    assert.deepEqual(detectImports(code), ["axios", "chalk", "zod"]);
  });

  });
