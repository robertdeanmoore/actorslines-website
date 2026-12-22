Knowledge-base articles held until an app release. Nothing here is built into the site:
src/lib/kb.ts loads only src/content/kb/*.md.

Held files. All publish with the Android release that carries the new Read screen (WIP #321, 4.11.x):

  New article:
    reading-view.md
  Replacements for a live article of the same name (the live one stays as it is until then):
    practice-edit-switch.md  (Read in the menus, current menu item names)
    teach-basics.md          (1 second shortest saved time)
    script-analysis.md       (removing the OpenRouter key from the phone)

To publish:
1. For each replacement, first compare it with the live file
   ("git diff --no-index src/content/kb/<name>.md src/content/kb-hold/<name>.md"). If the live
   article has been edited since it was copied here, carry that edit into the held file.
2. Set each file's "date:" to the release day.
3. Replacements: "git mv -f src/content/kb-hold/<name>.md src/content/kb/<name>.md".
   Their public/sitemap.xml lines already exist.
4. New article: "git mv src/content/kb-hold/reading-view.md src/content/kb/reading-view.md", then add
   its /kb/reading-view line to public/sitemap.xml.
5. Run "node --test worker/discoverability.test.ts" and "npm run build", then merge and deploy.
