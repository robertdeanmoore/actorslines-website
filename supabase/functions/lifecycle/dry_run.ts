// Dry run for the daily lifecycle job (WIP #255 P8). The job acts with no query (the daily workflow) or an exact
// `?run=live`; `?dry_run=1` and any other query, misspelt ones included, only count. A counting call
// runs the same code against this stand-in: reads go through, everything else is refused by default, so a step
// added later cannot act in a dry run by accident. Pure of Deno APIs so node --test can run it.

export const DRY_MODE = "DRY RUN: nothing was sent, changed or deleted";
export const LIVE_MODE = "LIVE";
export const NOT_RUN = "not run";

/** No query, or exactly `?run=live`: no other value, case, repeat or extra parameter. */
export function isLiveRun(url: string): boolean {
  const { search } = new URL(url);
  return search === "" || search === "?run=live";
}

/** Database functions that only read. purge_beta_data reads only when p_dry_run is true. */
const READ_ONLY_RPCS = new Set(["lifecycle_inactive_profiles", "lifecycle_has_active_licence", "attachment_deletions_batch"]);
const readsOnly = (name: string, args?: Record<string, unknown>) =>
  READ_ONLY_RPCS.has(name) || (name === "purge_beta_data" && args?.p_dry_run === true);

/** Stands for a write that was not made: any further filter is accepted, then it resolves to an empty success. */
function notDone(): unknown {
  const chain: unknown = new Proxy({}, {
    get: (_t, key) => key === "then"
      ? (ok: (r: unknown) => unknown, no: (e: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null, count: 0 }).then(ok, no)
      : () => chain,
  });
  return chain;
}

// deno-lint-ignore no-explicit-any
export function readOnlyClient(real: any): any {
  return {
    from: (table: string) => ({
      select: (...args: unknown[]) => real.from(table).select(...args),
      insert: notDone, update: notDone, upsert: notDone, delete: notDone,
    }),
    rpc: (name: string, args?: Record<string, unknown>) =>
      readsOnly(name, args) ? real.rpc(name, args)
        // Not passed on: the queue keeps its entries, and the files are still counted.
        : Promise.resolve(name === "attachment_deletions_ack" ? { data: 0, error: null } : { data: null, error: { code: "dry_run" } }),
    storage: { from: () => ({ remove: () => Promise.resolve({ data: [], error: null }) }) },
    auth: {
      admin: {
        getUserById: (id: string) => real.auth.admin.getUserById(id),
        deleteUser: () => Promise.resolve({ data: null, error: null }),
      },
    },
  };
}
