import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAal2 } from "./aal.ts";

const b64url = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const bearer = (claims: unknown) => `Bearer ${b64url({ alg: "HS256" })}.${b64url(claims)}.sig`;
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("isAal2: only an aal2 token passes", () => {
  assert.equal(isAal2(bearer({ aal: "aal2" })), true);
  assert.equal(isAal2(bearer({ aal: "aal2", name: "Zoë ÿþ~~??" })), true);
  assert.equal(isAal2(bearer({ aal: "aal1" })), false);
  assert.equal(isAal2(bearer({})), false);
  assert.equal(isAal2(bearer({ aal: ["aal2"] })), false);
});
test("isAal2: unreadable input fails closed", () => {
  for (const bad of [null, undefined, "", "Bearer", "Bearer x", "Bearer a.b.c", "Basic a.b.c", `x ${bearer({ aal: "aal2" })}`]) {
    assert.equal(isAal2(bad), false, String(bad));
  }
  assert.equal(isAal2(`Bearer a.${b64url(null)}.c`), false);
});
test("every function copy is byte-identical", () => {
  for (const d of ["invite", "dispatch", "trusted-device"]) assert.equal(read(`../${d}/aal.ts`), read("./aal.ts"), d);
});
test("each privileged path checks aal2 after getUser and before it acts", () => {
  const order = (file: string, ...marks: string[]) => {
    const src = read(file);
    let at = -1;
    for (const m of marks) {
      const next = src.indexOf(m, at + 1);
      assert.ok(next > at, `${file}: "${m}" missing or out of order`);
      at = next;
    }
  };
  order("./index.ts", "auth.getUser()", 'profile?.role !== "admin"', "!isAal2(authHeader)", "parseRequest(");
  order("../invite/index.ts", "auth.getUser()", 'profile?.role !== "admin"', "!isAal2(authHeader)", 'from("invites").insert');
  order("../dispatch/index.ts", "auth.getUser()", "isAdmin && action !== \"submit-request\" && !isAal2(authHeader)", 'action === "expunge-attachment"');
  order("../trusted-device/index.ts", "auth.getUser()", 'action === "issue"', "!isAal2(authHeader)", 'from("trusted_devices").insert');
});
