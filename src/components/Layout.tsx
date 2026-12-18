import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { supabaseConfigured } from "../lib/supabase";
import { useRouteFocus } from "../lib/useRouteFocus";
import { useRouteMeta } from "../lib/useRouteMeta";
import Footer from "./Footer";
import MobileMenu from "./ui/MobileMenu";
import SkipLink from "./ui/SkipLink";
import { NavDropdown, NavDropdownGroup, type NavDropdownItem } from "./ui/NavDropdown";

const SUPABASE_USERS_URL =
  "https://supabase.com/dashboard/project/dicywovaxxuwnkidinpn/auth/users";

function ExtIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v6A1.5 1.5 0 0 0 3.5 12h6A1.5 1.5 0 0 0 11 10.5V8" />
      <path d="M8.5 2H12v3.5M12 2 6.75 7.25" />
    </svg>
  );
}

const PUBLIC_PRODUCT_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/features", label: "Features" },
  { kind: "link", to: "/pricing", label: "Pricing" },
];

const RESOURCES_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/classics", label: "Free classic plays" },
  { kind: "link", to: "/tutorials", label: "Videos" },
  { kind: "link", to: "/kb", label: "Knowledge base" },
  { kind: "link", to: "/faq", label: "FAQ" },
  { kind: "link", to: "/support", label: "Support" },
];

const PRODUCT_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/features", label: "Features" },
  { kind: "link", to: "/pricing", label: "Pricing" },
  { kind: "link", to: "/classics", label: "Free classic plays" },
];

const COMMUNITY_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/board", label: "Enhancement board" },
  { kind: "link", to: "/requests", label: "My requests" },
];

const HELP_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/kb", label: "Knowledge base" },
  { kind: "link", to: "/tutorials", label: "Videos" },
  { kind: "link", to: "/faq", label: "FAQ" },
  { kind: "link", to: "/support", label: "Support" },
];

const ADMIN_USERS_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/admin/beta", label: "Beta applications" },
  { kind: "link", to: "/admin/invites", label: "Invites" },
];

const ADMIN_COMMERCIAL_ITEMS: NavDropdownItem[] = [
  { kind: "link", to: "/admin/licences", label: "Box office", active: (p) => p.startsWith("/admin/licences") },
  { kind: "link", to: "/admin/pricing", label: "Pricing" },
  { kind: "link", to: "/admin/codes", label: "Redemption codes" },
];

const ADMIN_EXTERNAL_ITEMS: NavDropdownItem[] = [
  { kind: "external", href: "/cms/", label: "Manage knowledge base", icon: <ExtIcon /> },
  { kind: "external", href: SUPABASE_USERS_URL, label: "Manage users (Supabase)", icon: <ExtIcon /> },
];

const ADMIN_MOBILE_LINKS: { to: string; label: string; end?: boolean; active?: (p: string) => boolean }[] = [
  { to: "/admin", label: "Request Queue", end: true, active: (p) => p === "/admin" || p.startsWith("/admin/requests") },
  { to: "/admin/beta", label: "Beta applications" },
  { to: "/admin/invites", label: "Invites" },
  { to: "/admin/licences", label: "Box office" },
  { to: "/admin/pricing", label: "Pricing" },
  { to: "/admin/codes", label: "Redemption codes" },
  { to: "/admin/telemetry", label: "Telemetry" },
];

const ADMIN_MOBILE_EXTERNAL = [
  { href: "/cms/", label: "Manage knowledge base" },
  { href: SUPABASE_USERS_URL, label: "Manage users (Supabase)" },
];

export default function Layout() {
  const { session, profile, signOut } = useAuth();
  const { pathname } = useLocation();
  useRouteFocus();
  useRouteMeta();

  const signedIn = Boolean(session && profile);
  const isAdmin = profile?.role === "admin";
  // The landing page lays out its own full-width sections; /features and /faq align with the
  // header/footer guide bars (Container "page") via their own Container, not the 5xl column.
  const fullBleed = pathname === "/" || pathname === "/features" || pathname === "/faq";

  const accountItems: NavDropdownItem[] = [
    { kind: "link", to: "/profile", label: "Profile & settings" },
    { kind: "divider" },
    { kind: "button", label: "Sign out", onClick: signOut },
  ];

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
        <NavDropdownGroup>
          <div className="al-header__row">
            <div className="al-header__bar">
              <Link to="/" className="al-brand" aria-label="Actors Lines, home">
                <img src="/assets/logo-mark.png" alt="" width={37} height={36} />
                <span>Actors Lines</span>
              </Link>

              <nav aria-label="Main" className="al-nav hidden md:flex">
                {signedIn ? (
                  <>
                    <NavLink to="/learn-lines" className="al-nav-link">Learn Lines</NavLink>
                    <NavDropdown label="Product" items={PRODUCT_ITEMS} />
                    <NavDropdown label="Community" items={COMMUNITY_ITEMS} />
                    <NavDropdown label="Help" items={HELP_ITEMS} />
                  </>
                ) : (
                  <>
                    <NavLink to="/features" className="al-nav-link">Features</NavLink>
                    <NavLink to="/pricing" className="al-nav-link">Pricing</NavLink>
                    <NavDropdown label="Resources" items={RESOURCES_ITEMS} />
                  </>
                )}
              </nav>

              <div className="al-actions">
                <div className="al-actions__desk hidden md:flex items-center gap-2">
                  {signedIn ? (
                    <NavDropdown label={profile?.display_name || "Account"} items={accountItems} align="right" />
                  ) : (
                    <Link to="/login" className="al-btn al-btn--ghost">Sign in</Link>
                  )}
                </div>

                <MobileMenu>
                  <nav aria-label="Main menu">
                    {signedIn ? (
                      <>
                        <p className="al-menu-section-heading">Product</p>
                        <NavLink to="/learn-lines" className="al-menu-link">Learn Lines</NavLink>
                        <NavLink to="/features" className="al-menu-link">Features</NavLink>
                        <NavLink to="/pricing" className="al-menu-link">Pricing</NavLink>
                        <NavLink to="/classics" className="al-menu-link">Free classic plays</NavLink>

                        <p className="al-menu-section-heading">Community</p>
                        <NavLink to="/board" className="al-menu-link">Enhancement board</NavLink>
                        <NavLink to="/requests" className="al-menu-link">My requests</NavLink>

                        <p className="al-menu-section-heading">Help</p>
                        <NavLink to="/kb" className="al-menu-link">Knowledge base</NavLink>
                        <NavLink to="/tutorials" className="al-menu-link">Videos</NavLink>
                        <NavLink to="/faq" className="al-menu-link">FAQ</NavLink>
                        <NavLink to="/support" className="al-menu-link">Support</NavLink>

                        <p className="al-menu-section-heading">Account</p>
                        <NavLink to="/profile" className="al-menu-link">Profile &amp; settings</NavLink>
                        <button type="button" onClick={signOut} className="al-menu-link">Sign out</button>

                        {isAdmin && (
                          <div className="al-menu-section--admin">
                            <p className="al-menu-section-heading">Admin</p>
                            {ADMIN_MOBILE_LINKS.map((item) => (
                              <NavLink
                                key={item.to}
                                to={item.to}
                                end={item.end}
                                className="al-menu-link"
                                aria-current={item.active ? (item.active(pathname) ? "page" : undefined) : undefined}
                              >
                                {item.label}
                              </NavLink>
                            ))}
                            {ADMIN_MOBILE_EXTERNAL.map((item) => (
                              <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer" className="al-menu-link">
                                {item.label}
                                <span className="sr-only"> (opens in new tab)</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <p className="al-menu-section-heading">Product</p>
                        {PUBLIC_PRODUCT_ITEMS.map((item) =>
                          item.kind === "link" ? (
                            <NavLink key={item.to} to={item.to} className="al-menu-link">{item.label}</NavLink>
                          ) : null,
                        )}

                        <p className="al-menu-section-heading">Resources</p>
                        <NavLink to="/classics" className="al-menu-link">Free classic plays</NavLink>
                        <NavLink to="/tutorials" className="al-menu-link">Videos</NavLink>
                        <NavLink to="/kb" className="al-menu-link">Knowledge base</NavLink>
                        <NavLink to="/faq" className="al-menu-link">FAQ</NavLink>
                        <NavLink to="/support" className="al-menu-link">Support</NavLink>

                        <p className="al-menu-section-heading">Account</p>
                        <Link to="/login" className="al-menu-link">Sign in</Link>
                      </>
                    )}
                  </nav>
                </MobileMenu>
              </div>
            </div>

            {signedIn && isAdmin && (
              <nav aria-label="Admin" className="al-admin-bar hidden md:block">
                <div className="al-admin-bar__inner">
                  <NavLink
                    to="/admin"
                    end
                    className={`al-admin-tab${
                      pathname === "/admin" || pathname.startsWith("/admin/requests") ? " al-admin-tab--active" : ""
                    }`}
                    aria-current={
                      pathname === "/admin" || pathname.startsWith("/admin/requests") ? "page" : undefined
                    }
                  >
                    Request Queue
                  </NavLink>
                  <NavDropdown label="Users &amp; Beta" variant="admin" items={ADMIN_USERS_ITEMS} />
                  <NavDropdown label="Commercial" variant="admin" items={ADMIN_COMMERCIAL_ITEMS} />
                  <NavLink to="/admin/telemetry" className="al-admin-tab">Telemetry</NavLink>
                  <NavDropdown
                    label="External"
                    variant="admin-ext"
                    align="right"
                    leadingIcon={<ExtIcon />}
                    items={ADMIN_EXTERNAL_ITEMS}
                    className="al-admin-bar__ext-wrap"
                  />
                </div>
              </nav>
            )}
          </div>
        </NavDropdownGroup>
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
