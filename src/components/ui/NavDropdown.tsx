import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { NavLink, useLocation } from "react-router-dom";

export type NavDropdownItem =
  | { kind: "link"; to: string; label: ReactNode; end?: boolean; active?: (pathname: string) => boolean }
  | { kind: "external"; href: string; label: ReactNode; icon?: ReactNode }
  | { kind: "button"; label: ReactNode; onClick: () => void }
  | { kind: "divider" };

export type NavDropdownAlign = "left" | "right";
export type NavDropdownVariant = "nav" | "admin" | "admin-ext";

interface NavDropdownGroupValue {
  openId: string | null;
  setOpenId: (id: string | null) => void;
}

const NavDropdownGroupContext = createContext<NavDropdownGroupValue | null>(null);

/** Shares one open dropdown id across the header and admin bar, so opening any closes the rest. */
export function NavDropdownGroup({ children }: { children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const value = useMemo(() => ({ openId, setOpenId }), [openId]);
  return <NavDropdownGroupContext.Provider value={value}>{children}</NavDropdownGroupContext.Provider>;
}

/** True when `item` (a link item) is the current page. */
export function isItemActive(item: NavDropdownItem, pathname: string): boolean {
  if (item.kind !== "link") return false;
  if (item.active) return item.active(pathname);
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + "/");
}

function cx(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function Chevron() {
  return (
    <svg
      className="al-dropdown__chevron"
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 4.5 6 8l3.5-3.5" />
    </svg>
  );
}

export interface NavDropdownProps {
  label: ReactNode;
  items: NavDropdownItem[];
  align?: NavDropdownAlign;
  variant?: NavDropdownVariant;
  className?: string;
  leadingIcon?: ReactNode;
}

/**
 * WAI-ARIA disclosure dropdown: a button toggling a sibling list panel. Deliberately not a
 * role="menu": the items are ordinary links and buttons. Open state is coordinated through
 * NavDropdownGroup when one is present, so only one dropdown in the shell is open at a time.
 */
export function NavDropdown({
  label,
  items,
  align = "left",
  variant = "nav",
  className,
  leadingIcon,
}: NavDropdownProps) {
  const group = useContext(NavDropdownGroupContext);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const [localOpen, setLocalOpen] = useState(false);

  const open = group ? group.openId === panelId : localOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (group) group.setOpenId(next ? panelId : null);
      else setLocalOpen(next);
    },
    [group, panelId],
  );
  const close = useCallback(() => setOpen(false), [setOpen]);

  // Close on navigation. Kept to a ref so a new setOpen identity (the group re-renders when any
  // dropdown opens) does not re-run this effect and immediately close the one just opened.
  const setOpenRef = useRef(setOpen);
  setOpenRef.current = setOpen;
  useEffect(() => {
    setOpenRef.current(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  const hasActiveChild = items.some((item) => isItemActive(item, pathname));

  return (
    <div ref={wrapperRef} className={cx("al-dropdown", className)}>
      <button
        ref={triggerRef}
        type="button"
        className={cx(
          "al-dropdown__trigger",
          `al-dropdown__trigger--${variant}`,
          hasActiveChild && "al-dropdown__trigger--active",
        )}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {leadingIcon}
        <span className="al-dropdown__label">{label}</span>
        <Chevron />
      </button>

      <ul
        id={panelId}
        className={cx("al-dropdown__panel", align === "right" && "al-dropdown__panel--right")}
        hidden={!open}
      >
        {items.map((item, i) => {
          if (item.kind === "divider") {
            return <li key={`divider-${i}`} role="separator" className="al-dropdown__divider" />;
          }
          if (item.kind === "external") {
            return (
              <li key={`external-${i}`}>
                <a
                  className="al-dropdown__item"
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={close}
                >
                  <span>{item.label}</span>
                  {item.icon}
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              </li>
            );
          }
          if (item.kind === "button") {
            return (
              <li key={`button-${i}`}>
                <button
                  type="button"
                  className="al-dropdown__item"
                  onClick={() => {
                    close();
                    item.onClick();
                  }}
                >
                  {item.label}
                </button>
              </li>
            );
          }
          const active = isItemActive(item, pathname);
          return (
            <li key={`link-${i}-${item.to}`}>
              <NavLink
                to={item.to}
                end={item.end}
                className="al-dropdown__item"
                aria-current={active ? "page" : undefined}
                onClick={close}
              >
                {item.label}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default NavDropdown;
