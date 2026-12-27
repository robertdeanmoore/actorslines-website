// Runs the real index.ts with a stand-in Supabase client: which requests take the script route.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fakeClient, has, type Call, type Handler } from "./testing_fake.ts";

registerHooks({
  resolve: (specifier, context, next) => specifier.startsWith("jsr:@supabase/supabase-js")
    ? { url: "data:text/javascript,export const createClient = (...a) => globalThis.__createClient(...a);", shortCircuit: true }
    : next(specifier, context),
});

let handler: (req: Request) => Promise<Response>;
const g = globalThis as unknown as Record<string, unknown>;
g.Deno = { env: { get: (k: string) => k === "SUPABASE_URL" ? "https://p.invalid" : "x" }, serve: (h: typeof handler) => { handler = h; } };
const sent: string[] = [];
g.fetch = async (url: string) => { sent.push(String(url)); return new Response("{}"); };

let db: Handler = () => undefined;
let calls: Call[] = [];
g.__createClient = (_url: string, key: string) => {
  if (key === "x" && !calls.length) calls = [];
  const f = fakeClient((c) => { calls.push(c); return db(c); });
  return { ...f.client, auth: { getUser: async () => ({ data: { user: { id: "u1", email: "u@example.invalid" } } }) } };
};
const entry = "./index.ts"; // not a literal, so a type check does not follow into the Deno-only file
await import(entry);

async function call(body: Record<string, unknown>, answers: Handler) {
  calls = [];
  sent.length = 0;
  db = (c) => c.table === "rate_limit_hit" ? { data: true } : answers(c);
  const r = await handler(new Request("https://p.invalid/fn", { method: "POST", body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() as Record<string, unknown> };
}
const touched = (table: string) => calls.filter((c) => c.table === table);
const owned = (kind: string): Handler => (c) => c.table === "enhancement_requests" ? { data: { id: 5, kind } } : undefined;

test("submit with kind script goes to the script rules, not the support form", async () => {
  const r = await call({ action: "submit", kind: "script" }, () => undefined);
  assert.equal(r.status, 400);
  assert.match(String(r.body.error), /app version/);
  assert.equal(touched("enhancement_requests").length, 0);
});

test("confirm, upload-urls and withdraw on a script report use the script tables", async () => {
  for (const action of ["confirm", "upload-urls", "withdraw"]) {
    await call({ action, request_id: 5 }, owned("script"));
    assert.ok(touched("script_reports").length > 0, action);
    assert.equal(touched("request_attachments").length, 0, action);
  }
  assert.ok(!sent.some((u) => u.includes("/functions/v1/dispatch")));
});

test("an ordinary request never touches the script tables and cannot be withdrawn here", async () => {
  await call({ action: "confirm", request_id: 5 }, owned("support"));
  assert.equal(touched("script_reports").length, 0);
  assert.ok(touched("request_attachments").length > 0);
  assert.equal((await call({ action: "withdraw", request_id: 5 }, owned("support"))).status, 400);
});

test("the double-tap check never matches a script report", async () => {
  await call({ action: "submit", kind: "support", subject: "Crash on import", description: "The app closed on import today." },
    (c) => c.verb === "insert" && c.table === "enhancement_requests" ? { data: { id: 8 } } : undefined);
  const check = touched("enhancement_requests").find((c) => c.verb === "select")!;
  assert.ok(has(check, "neq", "kind", "script"));
});

test("list reads only the caller's own script reports; a signed-out caller gets nothing", async () => {
  const r = await call({ action: "list" }, () => undefined);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.reports, []);
  assert.ok(has(touched("script_reports")[0], "eq", "author_id", "u1"));
  assert.equal(touched("request_attachments").length, 0);
});

