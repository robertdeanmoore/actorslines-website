---
title: Anonymous usage data
summary: Optionally share anonymous data about which features you use, so the app improves where it matters.
date: 2026-07-21
---

Usage data is only sent if you choose to turn on "Share anonymous usage data" in Settings. It's
off by default. (The app does go online for other things, such as signing in, checking your
licence, downloading voices, your phone's speech recognition service and Android's own backup:
see the [privacy policy](https://actorslines.app/privacy) for the full list.)

## What it does

When it's on, the app sends anonymous, non-identifying information about which features and
settings you actually use. That tells me — a solo developer — where to spend my time, so the
parts you rely on get the attention.

## What is and isn't sent

- Sent: which features you open, which settings you change, how often and how long you use the
  app, the app version, and a rough device model (the same detail a crash report already includes).
- A random ID is attached so events from one phone can be grouped together. It isn't linked to
  your name, email or account, and you can reset it any time from Settings.
- Not sent: your scripts, your recordings, character names, or anything you type. None of your
  content ever leaves your device through usage data.

## Reporting a recognition problem

If a script does not import properly, newer versions of the app let you send us the problem pages
with "Report this import". You need to be signed in. You pick the pages, 10 at most, see each one,
and tick two boxes to agree before you tap Send. A person looks at them, and we use them only to fix the
problem you reported. This is separate from usage data and works whether that is on or off.

Older versions of the app have "Report a recognition problem" instead, which sends only the short
piece of text you see and confirm.

> **Note:** An earlier version of the app also let you report a *misheard spoken* line, from
> Practice's Line Review menu ("Ignore and report"). That option was removed from the UI in
> v3.3.0 — only a mis-scanned *import* line can be reported now. The underlying reporting
> infrastructure is shared with Scene Review, so this may return for spoken lines in future, but
> it isn't reachable today.

## Turning it off

Switch "Share anonymous usage data" off at any time. That deletes the random ID and stops all
collection immediately.

> **Tip:** Full details are in the privacy policy, linked from the same Settings section and at
> actorslines.app/privacy.
