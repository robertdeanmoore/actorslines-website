import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import type { Licence } from "../../lib/types";
import { PRODUCT_LABELS } from "../../lib/types";
import { formatDate } from "../../lib/entitlements";
import { currentLicenceByUser } from "../../lib/licenceList";
import { Container } from "../../components/ui/Layout";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import LinkButton from "../../components/ui/LinkButton";
import { Badge } from "../../components/ui/Badge";
import { Field, Input } from "../../components/ui/Field";
import { ErrorState, LoadingState } from "../../components/ui/States";

interface UserResult {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
}

type CurrentLicence = Pick<Licence, "user_id" | "product_code" | "starts_at" | "ends_at" | "status">;

/**
 * Box office (WIP #269 F12): the user list is shown by default with each user's current licence;
 * the search box filters it. admin_search_users returns the 20 most recent matches, so the empty
 * search is "the 20 newest users". Redemption codes live on /admin/codes (F13).
 */
export default function AdminLicencesPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserResult[]>([]);
  const [current, setCurrent] = useState<Map<string, CurrentLicence>>(new Map());
  const [searching, setSearching] = useState(true);
  const [loadError, setLoadError] = useState("");

  async function load(q: string) {
    setSearching(true);
    setLoadError("");
    const { data, error } = await supabase.rpc("admin_search_users", { p_query: q.trim() });
    if (error) {
      setLoadError(error.message);
      setResults([]);
      setSearching(false);
      return;
    }
    const users = (data as UserResult[]) ?? [];
    setResults(users);
    if (users.length > 0) {
      const { data: lic } = await supabase
        .from("licences")
        .select("user_id, product_code, starts_at, ends_at, status")
        .in("user_id", users.map((u) => u.id));
      setCurrent(currentLicenceByUser((lic as CurrentLicence[]) ?? []));
    } else {
      setCurrent(new Map());
    }
    setSearching(false);
  }

  useEffect(() => {
    void load("");
  }, []);

  function search(e: React.FormEvent) {
    e.preventDefault();
    void load(query);
  }

  return (
    <Container size="page" className="al-members">
      <div className="al-page-head">
        <h1 className="al-page-title">Box office — licences</h1>
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/admin/codes" variant="secondary">Redemption codes</LinkButton>
          <LinkButton to="/admin" variant="secondary">← Request queue</LinkButton>
        </div>
      </div>

      <Card as="div" className="mt-6">
        <h2 className="al-card__title">Users</h2>
        <p className="mt-1 text-sm al-panel-text">
          {query.trim() === ""
            ? "The newest users and their current licence. Open one to grant or revoke."
            : `Users matching “${query.trim()}”. Open one to grant or revoke.`}
        </p>
        <form onSubmit={search} className="mt-4 flex items-end gap-2">
          <Field label="Filter by email or display name" className="flex-1">
            {(control) => (
              <Input {...control} placeholder="name@example.com"
                value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
          </Field>
          <Button type="submit" busy={searching}>
            {searching ? "Searching…" : "Search"}
          </Button>
        </form>
        <div className="mt-4">
          {searching && results.length === 0 && <LoadingState label="Loading…" />}
          {loadError && <ErrorState message={loadError} />}
          {!searching && !loadError && results.length === 0 && (
            <p className="text-sm al-panel-text">No users found.</p>
          )}
          {results.length > 0 && (
            <ul className="al-card-list">
              {results.map((u) => {
                const lic = current.get(u.id);
                return (
                  <li key={u.id}>
                    <Link
                      to={`/admin/licences/${u.id}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
                    >
                      <span className="flex-1 font-medium">{u.display_name || "(no name)"}</span>
                      <span>{u.email}</span>
                      {u.role === "admin" && <Badge tone="lilac">admin</Badge>}
                      {lic
                        ? <Badge tone="ok">{PRODUCT_LABELS[lic.product_code]} until {formatDate(lic.ends_at)}</Badge>
                        : <Badge tone="neutral">No current licence</Badge>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </Container>
  );
}
