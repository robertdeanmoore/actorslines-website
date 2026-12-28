import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAdminGate } from "./adminGate.ts";

const gate = (currentLevel: string | null, nextLevel: string | null) =>
  decideAdminGate({ data: { currentLevel, nextLevel }, error: null });

test("aal2 session is let in", () => assert.equal(gate("aal2", "aal2"), "admin"));
test("trusted device (aal1, enrolled) is asked for the code", () => assert.equal(gate("aal1", "aal2"), "stepup"));
test("admin with no authenticator must enrol, never let in", () => assert.equal(gate("aal1", "aal1"), "enrol"));
test("unreadable level fails closed", () => {
  assert.equal(decideAdminGate({ data: null, error: null }), "error");
  assert.equal(decideAdminGate({ data: { currentLevel: "aal2", nextLevel: "aal2" }, error: new Error("x") }), "error");
  assert.equal(gate(null, null), "enrol");
});
