import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { supabaseConfigured } from "../lib/supabase";
import { isNightTheme } from "../lib/theme";
import { useRouteFocus } from "../lib/useRouteFocus";
import { useRouteMeta } from "../lib/useRouteMeta";
import Footer from "./Footer";
import MobileMenu from "./ui/MobileMenu";
import SkipLink from "./ui/SkipLink";

type NavItem = { to: string; label: string };

const PUBLIC_LINKS: NavItem[] = [
  { to: "/features", label: "Features" },
  { to: "/classics", label: "Classics" },
  { to: "/faq", label: "FAQ" },
  { to: "/kb", label: "Help" },
  { to: "/tutorials", label: "Videos" },
  { to: "/support", label: "Support" },
];

const MEMBER_LINKS: NavItem[] = [
  { to: "/learn-lines", label: "Learn Lines" },
  { to: "/kb", label: "Knowledge base" },
  { to: "/board", label: "Enhancement board" },
  { to: "/requests", label: "My requests" },
];

// Support joins the signed-in header in the night look only: with it the standard look's header
// wraps to two lines at 1080-1280, where main stays on one (WIP 257 D8). /support stays reachable by URL;
// the standard look is a rollback/preview look only.
const NIGHT_MEMBER_LINKS: NavItem[] = [
  { to: "/tutorials", label: "Videos" },
  { to: "/support", label: "Support" },
];

type AdminNavItem = NavItem & { end?: boolean; active?: (pathname: string) => boolean };

const ADMIN_TABS: AdminNavItem[] = [
  {
    to: "/admin", label: "Request Queue", end: true,
    active: (p) => p === "/admin" || p.startsWith("/admin/requests"),
  },
  { to: "/admin/invites", label: "Invites" },
  { to: "/admin/licences", label: "Box office", active: (p) => p.startsWith("/admin/licences") },
  { to: "/admin/pricing", label: "Pricing" },
  { to: "/admin/codes", label: "Redemption codes" },
  { to: "/admin/beta", label: "Beta applications" },
  { to: "/admin/telemetry", label: "Usage telemetry" },
];

function ExtIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v6A1.5 1.5 0 0 0 3.5 12h6A1.5 1.5 0 0 0 11 10.5V8" />
      <path d="M8.5 2H12v3.5M12 2 6.75 7.25" />
    </svg>
  );
}

export default function Layout() {
  const { session, profile, signOut } = useAuth();
  const { pathname } = useLocation();
  useRouteFocus();
  useRouteMeta();

  const signedIn = Boolean(session && profile);
  const isAdmin = profile?.role === "admin";
  const links = signedIn ? [...MEMBER_LINKS, ...(isNightTheme() ? NIGHT_MEMBER_LINKS : [])] : PUBLIC_LINKS;
  // The landing page lays out its own full-width sections; /features and /faq align with the
  // header/footer guide bars (Container "page") via their own Container, not the 5xl column.
  const fullBleed = pathname === "/" || pathname === "/features" || pathname === "/faq";

  return (
    <div className="min-h-screen flex flex-col">
      <SkipLink />

      {import.meta.env.DEV && !supabaseConfigured && (
        <div className="al-dev-bar">
          Backend not configured yet — accounts and sign-in are disabled until the
          Supabase values are added to <code>.env</code> (SETUP.md, step S2).
        </div>
      )}

      <header className="al-header">
        <div className="al-header__row">
          <div className="al-header__bar">
            <Link to="/" className="al-brand" aria-label="Actors Lines, home">
              <img src="/assets/logo-mark.png" alt="" width={37} height={36} />
              <span>Actors Lines</span>
            </Link>

            <nav aria-label="Main" className="al-nav hidden md:flex">
              {links.map((item) => (
                <NavLink key={item.to + item.label} to={item.to} className="al-nav-link">
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="al-actions">
              <div className="al-actions__desk hidden md:flex items-center gap-2">
                {signedIn ? (
                  <>
                    <NavLink to="/profile" className="al-nav-link">
                      {profile?.display_name || "Profile"}
                    </NavLink>
                    <button type="button" onClick={signOut} className="al-btn al-btn--ghost">
                      Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="al-btn al-btn--ghost">Sign in</Link>
                  </>
                )}
              </div>

              <MobileMenu>
                <nav aria-label="Main menu">
                  {links.map((item) => (
                    <NavLink key={item.to + item.label} to={item.to} className="al-menu-link">
                      {item.label}
                    </NavLink>
                  ))}
                  {signedIn ? (
                    <>
                      <NavLink to="/profile" className="al-menu-link">
                        {profile?.display_name || "Profile"}
                      </NavLink>
                      <button type="button" onClick={signOut} className="al-menu-link">
                        Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link to="/login" className="al-menu-link">Sign in</Link>
                    </>
                  )}
                </nav>
              </MobileMenu>
            </div>
          </div>

          {signedIn && isAdmin && (
            <nav aria-label="Admin" className="al-admin-bar">
              <div className="al-admin-bar__inner">
                {ADMIN_TABS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `al-admin-tab${item.active?.(pathname) || (isActive && item.end) ? " al-admin-tab--active" : ""}`
                    }
                    aria-current={item.active?.(pathname) ? "page" : undefined}
                  >
                    {item.label}
                  </NavLink>
                ))}
                <span className="al-admin-bar__divider" aria-hidden="true" />
                <a className="al-admin-bar__ext" href="/cms/" target="_blank" rel="noopener noreferrer">
                  Manage knowledge base
                  <ExtIcon />
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
                <a
                  className="al-admin-bar__ext"
                  href="https://supabase.com/dashboard/project/dicywovaxxuwnkidinpn/auth/users"
                  target="_blank" rel="noopener noreferrer"
                >
                  Manage users
                  <ExtIcon />
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              </div>
            </nav>
          )}
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 w-full">
        {fullBleed ? (
          <Outlet />
        ) : (
          <div className="mx-auto w-full max-w-5xl px-4 py-8">
            <Outlet />
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
