import { forwardRef, useEffect, useRef, useState } from "react";
import { Turnstile, type TurnstileInstance, type WidgetSize } from "@marsidev/react-turnstile";
import { isNightTheme } from "../lib/theme";

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

/** True once VITE_TURNSTILE_SITE_KEY is set (see .env.example). */
export const turnstileConfigured = Boolean(siteKey);

const COMPACT_QUERY = "(max-width: 30rem)";

/** A blocked script can hang without an error event, so no widget after this long counts as failed. */
const LOAD_TIMEOUT_MS = 15_000;

/**
 * Night forms: the normal widget is 300px wide and clips in a 390px phone card; compact (150px) fits.
 * Follows the viewport (rotation, resize) through the media-query change event; TurnstileWidget
 * remounts when the value flips because Turnstile cannot change size after it renders.
 */
export function useNightWidgetSize(): WidgetSize {
  const [size, setSize] = useState<WidgetSize>(() =>
    typeof window !== "undefined" && window.matchMedia(COMPACT_QUERY).matches ? "compact" : "normal",
  );
  useEffect(() => {
    const mq = window.matchMedia(COMPACT_QUERY);
    const onChange = () => setSize(mq.matches ? "compact" : "normal");
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return size;
}

type Props = {
  onToken: (token: string | null) => void;
  size?: WidgetSize;
  /** Widget colour scheme; omitted keeps Turnstile's own default (auto). */
  theme?: "light" | "dark" | "auto";
  /** Replaces the default wrapper classes (night-look callers only). */
  className?: string;
  /** One short line, shown only if the widget never loaded: for the app's 160dp WebView. */
  brief?: boolean;
};

/**
 * Renders the Cloudflare Turnstile challenge and reports the resulting token via
 * onToken. If VITE_TURNSTILE_SITE_KEY isn't set (e.g. local dev without a Turnstile
 * site configured) this renders nothing and never calls onToken — callers gate
 * "requires a token" behind `turnstileConfigured` so forms keep working without one.
 */
const TurnstileWidget = forwardRef<TurnstileInstance, Props>(function TurnstileWidget(
  { onToken, size, theme, className, brief },
  ref,
) {
  const renderedSize = size ?? "normal";
  const firstSize = useRef(renderedSize);
  // A size change remounts the widget (key below), which discards any token already issued:
  // tell the form so submit stays disabled until the new challenge passes.
  useEffect(() => {
    if (firstSize.current !== renderedSize) {
      firstSize.current = renderedSize;
      onToken(null);
    }
  }, [renderedSize, onToken]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!siteKey || loaded) return;
    const timer = window.setTimeout(() => setFailed(true), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [loaded]);
  if (!siteKey) return null;
  // Message only: submit stays disabled until Turnstile issues a token.
  const fail = () => {
    setFailed(true);
    onToken(null);
  };
  return (
    <>
      {/* A widget that never loaded leaves only an empty box, so hide it until it does. */}
      <div className={className ?? "mt-4 min-h-[65px]"} style={failed && !loaded ? { display: "none" } : undefined}>
        <Turnstile
          key={renderedSize}
          ref={ref}
          siteKey={siteKey}
          options={{ size: renderedSize, ...(theme ? { theme } : {}) }}
          scriptOptions={{ onError: fail }}
          onWidgetLoad={() => {
            setLoaded(true);
            setFailed(false);
          }}
          onSuccess={(token) => {
            setFailed(false);
            onToken(token);
          }}
          onExpire={() => onToken(null)}
          onError={fail}
          onUnsupported={fail}
        />
      </div>
      {failed && !(brief && loaded) && (
        <p role="alert" className={isNightTheme() ? "al-hint" : "mt-2 text-sm text-red-600"} style={{ marginBottom: brief ? 0 : "0.75rem" }}>
          {brief ? (
            "Security check blocked. Try another network."
          ) : (
            <>
              The security check could not load or finish. A content filter, parental-control app or VPN may be
              blocking challenges.cloudflare.com. Reload the page, or try another device or network. Still stuck? Email
              hello@actorslines.app.
            </>
          )}
        </p>
      )}
    </>
  );
});

export default TurnstileWidget;
