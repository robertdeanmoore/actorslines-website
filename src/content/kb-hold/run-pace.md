---
title: Pace between lines
summary: Dial how snappily one cue line leads into the next in Practice and Teach — or overlap them.
date: 2026-12-23
---

The "Pace (ms)" setting controls how another character's line, a sound effect or a lighting cue
leads into the next one, in Practice and Teach. It ranges from -1000 to 1000, and
defaults to 150ms.

**Pace never delays your own line.** Your turn starts as soon as your cue ends, in Practice and
Teach, including when you ask for the cue again.

## Positive values: a pause

- After a cue finishes, the run waits that many milliseconds before the next cue starts. Lower is
  snappier; 0 means no wait at all. No wait is added before your own line.

## Negative values: overlap

- A negative Pace starts the next line's audio early, before the current one has finished — the
  two overlap, the way real overlapping dialogue does, for a quicker back-and-forth than 0ms
  alone can give you.
- Overlap only happens between two consecutive other-character cue lines, in Practice. It
  never overlaps into a Skip marker, a sound effect, a lighting cue, or your own
  line — those always keep their own timing.

> **Tip:** Skip markers always use a fixed, snappy 100ms gap of their own — the Pace setting
> never affects how quickly a Skip card moves the run along.

> **Tip:** A lighting cue shows on the page and takes up a Pace beat as the run passes it, but
> is never read aloud — in any mode, Practice or Teach. The voice performs character
> dialogue only, not stage directions or cues for the lighting board.

> **Tip:** Teach mode accepts the same -1000 to 1000 range but treats negative values as 0 — it
> doesn't overlap audio yet.
