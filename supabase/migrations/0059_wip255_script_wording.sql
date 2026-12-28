-- WIP #255 P8: the public wording for script problem reports, for the text that lives in the database
-- (FAQ, features, front page). The same wording as the code defaults in this change.
--
-- GO-LIVE ORDER: merge the wording PR, then apply this at once (the wrapper reads origin/main); both before
-- the app release and before script report intake opens to users. NOT YET APPLIED.
--
-- Each row changes only if it still holds the text it was seeded with: Robert's own edits are never
-- overwritten. New questions are added only if absent. Safe to run again.
-- Partial on purpose, not all-or-nothing: the rows are independent, and one edited answer must not leave the
-- other six still saying that scripts are never uploaded. A skipped row is listed in a warning. The migration
-- wrapper does not show warnings, so after applying, read the seven texts on /faq, /features and the home page.
do $mig$
declare
  skipped text[] := '{}';
begin
  -- 1. FAQ "Where are my scripts kept?"
  update public.faq_items set answer = $t$In the app, on your phone. They are not uploaded to us, unless you choose to send us pages of a script that will not import properly. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.$t$, updated_at = now()
   where question = $t$Where are my scripts kept?$t$ and answer = $t$In the app, on your phone: they are not uploaded to us. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.$t$;
  if not found and not exists (select 1 from public.faq_items
      where question = $t$Where are my scripts kept?$t$ and answer = $t$In the app, on your phone. They are not uploaded to us, unless you choose to send us pages of a script that will not import properly. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.$t$) then
    skipped := array_append(skipped, $t$1: faq_items "Where are my scripts kept?"$t$);
  end if;

  -- 2. FAQ "Can I delete my account?"
  update public.faq_items set answer = $t$Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board and any script pages you sent us in a report. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.$t$, updated_at = now()
   where question = $t$Can I delete my account?$t$ and answer = $t$Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.$t$;
  if not found and not exists (select 1 from public.faq_items
      where question = $t$Can I delete my account?$t$ and answer = $t$Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board and any script pages you sent us in a report. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.$t$) then
    skipped := array_append(skipped, $t$2: faq_items "Can I delete my account?"$t$);
  end if;

  -- 3. FAQ, new question in "Using it", added at the end
  if not exists (select 1 from public.faq_items where question = $t$My script will not import properly. Can you look at it?$t$) then
    insert into public.faq_items (category_id, question, answer, sort_order)
    select c.id, $t$My script will not import properly. Can you look at it?$t$, $t$Yes. In newer versions of the app, sign in and tap "Report this import" straight after the import. Pick the problem pages, 10 at most, and tell us what went wrong. A person looks at them. We do not give your pages to any online AI service or AI assistant, and we use them only to fix the problem you reported.

We delete the pages from our server 90 days after we close your report, and never later than 180 days after we receive it. System snapshots may hold a copy for up to 7 days more. You can withdraw a report at any time. Our [privacy policy](/privacy) has the details.

We cannot fix every script. Handwritten scripts, screenplays, scripts with two speakers side by side and scripts in non-Latin alphabets are not supported.$t$,
           coalesce((select max(i.sort_order) + 1 from public.faq_items i where i.category_id = c.id), 0)
      from public.faq_categories c where c.title = $t$Using it$t$ order by c.sort_order limit 1;
    if not found then
      skipped := array_append(skipped, $t$3: new faq_items row, category "Using it" not found$t$);
    end if;
  elsif not exists (select 1 from public.faq_items where question = $t$My script will not import properly. Can you look at it?$t$ and answer = $t$Yes. In newer versions of the app, sign in and tap "Report this import" straight after the import. Pick the problem pages, 10 at most, and tell us what went wrong. A person looks at them. We do not give your pages to any online AI service or AI assistant, and we use them only to fix the problem you reported.

We delete the pages from our server 90 days after we close your report, and never later than 180 days after we receive it. System snapshots may hold a copy for up to 7 days more. You can withdraw a report at any time. Our [privacy policy](/privacy) has the details.

We cannot fix every script. Handwritten scripts, screenplays, scripts with two speakers side by side and scripts in non-Latin alphabets are not supported.$t$) then
    skipped := array_append(skipped, $t$3: faq_items "My script will not import properly. Can you look at it?" already there with another answer$t$);
  end if;

  -- 4. FAQ, new question in "Help", added at the end
  if not exists (select 1 from public.faq_items where question = $t$I own the rights to a script. How do I ask you to delete pages from it?$t$) then
    insert into public.faq_items (category_id, question, answer, sort_order)
    select c.id, $t$I own the rights to a script. How do I ask you to delete pages from it?$t$, $t$Email [hello@actorslines.app](mailto:hello@actorslines.app) with the title and how the rights are yours. You do not need an account. We will look for pages from that script in the reports people have sent us, delete any we find and tell you when we have done so. We cannot see or delete scripts on people's own phones.$t$,
           coalesce((select max(i.sort_order) + 1 from public.faq_items i where i.category_id = c.id), 0)
      from public.faq_categories c where c.title = $t$Help$t$ order by c.sort_order limit 1;
    if not found then
      skipped := array_append(skipped, $t$4: new faq_items row, category "Help" not found$t$);
    end if;
  elsif not exists (select 1 from public.faq_items where question = $t$I own the rights to a script. How do I ask you to delete pages from it?$t$ and answer = $t$Email [hello@actorslines.app](mailto:hello@actorslines.app) with the title and how the rights are yours. You do not need an account. We will look for pages from that script in the reports people have sent us, delete any we find and tell you when we have done so. We cannot see or delete scripts on people's own phones.$t$) then
    skipped := array_append(skipped, $t$4: faq_items "I own the rights to a script. How do I ask you to delete pages from it?" already there with another answer$t$);
  end if;

  -- 5. Features: description
  update public.features set description = $t$In the app, your scripts are stored on your phone. They are not uploaded to us unless you choose to send us pages that will not import. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.$t$, updated_at = now()
   where slug = 'your-plays-are-yours' and description = $t$In the app, your scripts are stored on your phone and are not uploaded to us. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.$t$;
  if not found and not exists (select 1 from public.features
      where slug = 'your-plays-are-yours' and description = $t$In the app, your scripts are stored on your phone. They are not uploaded to us unless you choose to send us pages that will not import. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.$t$) then
    skipped := array_append(skipped, '5: features your-plays-are-yours, description');
  end if;

  -- 6. Features: the one bullet, wherever it now sits; other bullets are left as they are
  update public.features set updated_at = now(), bullets = (
      select jsonb_agg(case when x.e = to_jsonb($t$Scripts added in the app stay on your phone and are never uploaded to our servers.$t$::text) then to_jsonb($t$Scripts added in the app stay on your phone unless you choose to send us problem pages. We use those only to fix the problem, then delete them.$t$::text) else x.e end
                       order by x.n)
        from jsonb_array_elements(bullets) with ordinality as x(e, n))
   where slug = 'your-plays-are-yours' and bullets @> jsonb_build_array($t$Scripts added in the app stay on your phone and are never uploaded to our servers.$t$::text);
  if not found and not exists (select 1 from public.features
      where slug = 'your-plays-are-yours' and bullets @> jsonb_build_array($t$Scripts added in the app stay on your phone unless you choose to send us problem pages. We use those only to fix the problem, then delete them.$t$::text)) then
    skipped := array_append(skipped, '6: features your-plays-are-yours, first bullet');
  end if;

  -- 7. Front page "trust" line. With no stored row the site shows the code default, already the new text.
  update public.front_page_sections set updated_at = now(), content = jsonb_set(content, '{lines}', (
      select jsonb_agg(case when x.e = to_jsonb($t$In the app, your scripts are stored on your phone and are not uploaded to us. Android backup and speech recognition can involve Google.$t$::text) then to_jsonb($t$In the app, your scripts stay on your phone unless you choose to send us pages that will not import. Android backup and speech recognition can involve Google.$t$::text) else x.e end
                       order by x.n)
        from jsonb_array_elements(content -> 'lines') with ordinality as x(e, n)))
   where section_key = 'trust' and content -> 'lines' @> jsonb_build_array($t$In the app, your scripts are stored on your phone and are not uploaded to us. Android backup and speech recognition can involve Google.$t$::text);
  if not found and exists (select 1 from public.front_page_sections where section_key = 'trust'
      and not coalesce(content -> 'lines' @> jsonb_build_array($t$In the app, your scripts stay on your phone unless you choose to send us pages that will not import. Android backup and speech recognition can involve Google.$t$::text), false)) then
    skipped := array_append(skipped, '7: front_page_sections trust, first line');
  end if;

  if cardinality(skipped) > 0 then
    raise warning 'wording 0059: not changed because the text differs from what was expected: %',
      array_to_string(skipped, '; ');
  end if;
end
$mig$;
