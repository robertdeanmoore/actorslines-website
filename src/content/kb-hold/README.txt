Knowledge-base articles held until an app release. Nothing here is built into the site:
src/lib/kb.ts loads only src/content/kb/*.md.

Held files. All publish with the Android release that carries the new Read screen (WIP #321, 4.11.x),
except archived-plays.md (see below).

  New article:
    archived-plays.md        (archived plays cannot be opened; automatic return on upgrade)
  Replacements for a live article of the same name (the live one stays as it is until then):
    practice-edit-switch.md  (Read in the menus, current menu item names)
    teach-basics.md          (Teach button, new option names, 1 second shortest saved time)
    script-analysis.md       (removing the OpenRouter key from the phone)
    running-a-scene.md       (Edit / Practice / Read menu names, no "Run Mode")
    line-review.md           (no "Run Mode")
    reveal-modes.md          (where the column settings are)
    line-stats.md            (no "Run mode")
    fast-path-timing.md      (Teach button and option names)
    selftape.md              (Teach button, "All recordings")
    cue-to-cue.md            (Teach dialog name)
    run-pace.md              (Pace no longer delays your own line; needs 4.11.9 or later)

archived-plays.md was written from Robert's decision of 2026-12-22, before the app code did it
(4.11.6 still says an archived play can be opened). Publish it only with the release that blocks
opening archived plays and restores them on upgrade, and check its wording against that build first.

When practice-edit-switch.md is published, restore the link text in kb/reading-view.md to
"Switching between Practice, Edit and Read".

To publish:
1. For each replacement, first compare it with the live file
   ("git diff --no-index src/content/kb/<name>.md src/content/kb-hold/<name>.md"). If the live
   article has been edited since it was copied here, carry that edit into the held file.
2. Set each file's "date:" to the release day.
3. Replacements: "git mv -f src/content/kb-hold/<name>.md src/content/kb/<name>.md".
   Their public/sitemap.xml lines already exist.
4. New articles: "git mv src/content/kb-hold/<name>.md src/content/kb/<name>.md", then add
   its /kb/<name> line to public/sitemap.xml.
5. Run "node --test worker/discoverability.test.ts" and "npm run build", then merge and deploy.
