import { useEffect, useState } from "react";
import TurnstileWidget, { turnstileConfigured } from "../../components/TurnstileWidget";
import { useNoindex } from "../../lib/useNoindex";

declare global {
  interface Window {
    AndroidTurnstile?: {
      onToken: (token: string | null) => void;
    };
  }
}

export function captchaTheme(search: string): "light" | "dark" | "auto" {
  const value = new URLSearchParams(search).get("theme");
  if (value === "light" || value === "dark") return value;
  return "auto";
}

/**
 * Chrome-free leaf page loaded inside the Android app's WebView during sign-in, never linked
 * from anywhere in the site itself. Turnstile validates by page origin, not by calling app, so
 * this is the only way to get a native sign-in past Supabase's Attack Protection CAPTCHA —
 * see ActorsVoice's docs/plans/box-office-phase-0.md and the app's TurnstileChallenge.kt.
 * Transparent, margin-free and centred so the compact widget (150x140) fits the app's 160dp
 * WebView; `?theme=light|dark` matches the app's resolved theme (Iris 49 U3).
 */
export default function MobileCaptchaPage() {
  useNoindex();
  const [hasBridge, setHasBridge] = useState(false);
  const theme = captchaTheme(typeof window !== "undefined" ? window.location.search : "");

  useEffect(() => {
    setHasBridge(typeof window !== "undefined" && Boolean(window.AndroidTurnstile));
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const savedHtmlBg = html.style.background;
    const savedBodyBg = body.style.background;
    const savedColorScheme = html.style.colorScheme;
    html.style.background = "transparent";
    body.style.background = "transparent";
    html.style.colorScheme = theme === "light" ? "light" : theme === "dark" ? "dark" : "light dark";
    return () => {
      html.style.background = savedHtmlBg;
      body.style.background = savedBodyBg;
      html.style.colorScheme = savedColorScheme;
    };
  }, [theme]);

  function reportToken(token: string | null) {
    window.AndroidTurnstile?.onToken(token);
  }

  if (!hasBridge) {
    return (
      <div className="max-w-sm mx-auto px-6 py-4 text-center text-sm text-gray-500">
        This page is used by the Actors Lines app during sign-in and isn't meant to be opened
        directly.
      </div>
    );
  }

  if (!turnstileConfigured) {
    return (
      <div className="max-w-sm mx-auto px-6 py-4 text-center text-sm text-gray-500">
        CAPTCHA isn't configured in this environment.
      </div>
    );
  }

  return (
    <div className="flex justify-center">
      <TurnstileWidget onToken={reportToken} size="compact" theme={theme} className="" brief />
    </div>
  );
}
