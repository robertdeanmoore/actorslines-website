// Test helper only: a recording stand-in for the supabase-js service client. Not imported by any function.

export type Call = { table: string; verb: string; values?: unknown; filters: unknown[][] };
export type Result = { data?: unknown; error?: { code?: string } | null };
export type Handler = (call: Call) => Result | undefined;

export function fakeClient(handler: Handler = () => undefined, storage: Handler = () => undefined) {
  const calls: Call[] = [];
  const answer = (h: Handler, call: Call): Result => {
    calls.push(call);
    return { data: [], error: null, ...h(call) };
  };
  const builder = (table: string) => {
    const call: Call = { table, verb: "select", filters: [] };
    const b: Record<string, unknown> = {};
    for (const verb of ["insert", "update", "delete"]) {
      b[verb] = (values?: unknown) => { call.verb = verb; call.values = values; return b; };
    }
    for (const f of ["select", "eq", "neq", "not", "in", "lt", "gt", "gte", "order", "limit", "range"]) {
      b[f] = (...args: unknown[]) => { call.filters.push([f, ...args]); return b; };
    }
    b.single = b.maybeSingle = () => b;
    b.then = (ok: (r: Result) => unknown, no: (e: unknown) => unknown) =>
      new Promise<Result>((r) => r(answer(handler, call))).then(ok, no);
    return b;
  };
  const client = {
    from: builder,
    rpc: async (name: string, values: unknown) => answer(handler, { table: name, verb: "rpc", values, filters: [] }),
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => answer(storage, { table: bucket, verb: "remove", values: paths, filters: [] }),
        list: async (prefix: string) => answer(storage, { table: bucket, verb: "list", values: prefix, filters: [] }),
        createSignedUploadUrl: async (path: string) => answer(storage, {
          table: bucket, verb: "sign", values: path, filters: [],
        }),
      }),
    },
  };
  const trail = () => calls.map((c) => `${c.verb} ${c.table}`);
  return { client, calls, trail };
}

export const has = (call: Call, ...filter: unknown[]) =>
  call.filters.some((f) => JSON.stringify(f) === JSON.stringify(filter));
