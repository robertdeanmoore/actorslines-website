Knowledge-base articles held until an app release. Nothing here is built into the site:
src/lib/kb.ts loads only src/content/kb/*.md.

To publish: git mv the .md file into src/content/kb/, add its /kb/<name> line to
public/sitemap.xml, run "node --test worker/discoverability.test.ts", then merge and deploy.

reading-view.md: publish with the Android release that carries the new Read screen (WIP #321).
