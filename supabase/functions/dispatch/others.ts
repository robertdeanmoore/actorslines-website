// The duplicate-check query of AI triage: other requests' titles and text go to the model with it, so script
// problem reports are left out in the query itself (WIP #255 P8).

// deno-lint-ignore no-explicit-any
export function otherRequestsQuery(admin: any, id: number) {
  return admin.from("enhancement_requests").select("id, title, goal")
    .neq("id", id).neq("kind", "script").order("created_at", { ascending: false }).limit(200);
}
