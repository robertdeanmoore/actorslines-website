-- 0059 on the seeded rows, and on rows Robert has edited. Each case rolls back.
\set ON_ERROR_STOP on
begin;
insert into public.front_page_sections (section_key, content)
  values ('trust', jsonb_build_object('title', 't', 'lines', jsonb_build_array($t$In the app, your scripts are stored on your phone and are not uploaded to us. Android backup and speech recognition can involve Google.$t$::text, 'Kept line.')));
\i migrations/0059_wip255_script_wording.sql
do $t$ begin
  assert (select count(*) from public.faq_items where question = $q$Where are my scripts kept?$q$ and answer = $q$In the app, on your phone. They are not uploaded to us, unless you choose to send us pages of a script that will not import properly. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.$q$)
    + (select count(*) from public.faq_items where question = $q$Can I delete my account?$q$ and answer = $q$Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board and any script pages you sent us in a report. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.$q$)
    + (select count(*) from public.faq_items where question = $q$My script will not import properly. Can you look at it?$q$ and answer = $q$Yes. In newer versions of the app, sign in and tap "Report this import" straight after the import. Pick the problem pages, 10 at most, and tell us what went wrong. A person looks at them. We do not give your pages to any online AI service or AI assistant, and we use them only to fix the problem you reported.

We delete the pages from our server 90 days after we close your report, and never later than 180 days after we receive it. System snapshots may hold a copy for up to 7 days more. You can withdraw a report at any time. Our [privacy policy](/privacy) has the details.

We cannot fix every script. Handwritten scripts, screenplays, scripts with two speakers side by side and scripts in non-Latin alphabets are not supported.$q$)
    + (select count(*) from public.faq_items where question = $q$I own the rights to a script. How do I ask you to delete pages from it?$q$ and answer = $q$Email [hello@actorslines.app](mailto:hello@actorslines.app) with the title and how the rights are yours. You do not need an account. We will look for pages from that script in the reports people have sent us, delete any we find and tell you when we have done so. We cannot see or delete scripts on people's own phones.$q$)
    + (select count(*) from public.features where slug = 'your-plays-are-yours' and description = $q$In the app, your scripts are stored on your phone. They are not uploaded to us unless you choose to send us pages that will not import. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.$q$)
    + (select count(*) from public.features where slug = 'your-plays-are-yours' and bullets @> jsonb_build_array($q$Scripts added in the app stay on your phone unless you choose to send us problem pages. We use those only to fix the problem, then delete them.$q$::text))
    + (select count(*) from public.front_page_sections where section_key = 'trust' and content -> 'lines' @> jsonb_build_array($q$In the app, your scripts stay on your phone unless you choose to send us pages that will not import. Android backup and speech recognition can involve Google.$q$::text)) = 7, 'untouched rows: all seven are changed';
  assert (select content -> 'lines' ->> 1 from public.front_page_sections where section_key = 'trust') = 'Kept line.';
  assert (select jsonb_array_length(bullets) from public.features where slug = 'your-plays-are-yours') = 3;
end $t$;
\i migrations/0059_wip255_script_wording.sql
do $t$ begin
  assert (select count(*) from public.faq_items where question = $q$Where are my scripts kept?$q$ and answer = $q$In the app, on your phone. They are not uploaded to us, unless you choose to send us pages of a script that will not import properly. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.$q$)
    + (select count(*) from public.faq_items where question = $q$Can I delete my account?$q$ and answer = $q$Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board and any script pages you sent us in a report. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.$q$)
    + (select count(*) from public.faq_items where question = $q$My script will not import properly. Can you look at it?$q$ and answer = $q$Yes. In newer versions of the app, sign in and tap "Report this import" straight after the import. Pick the problem pages, 10 at most, and tell us what went wrong. A person looks at them. We do not give your pages to any online AI service or AI assistant, and we use them only to fix the problem you reported.

We delete the pages from our server 90 days after we close your report, and never later than 180 days after we receive it. System snapshots may hold a copy for up to 7 days more. You can withdraw a report at any time. Our [privacy policy](/privacy) has the details.

We cannot fix every script. Handwritten scripts, screenplays, scripts with two speakers side by side and scripts in non-Latin alphabets are not supported.$q$)
    + (select count(*) from public.faq_items where question = $q$I own the rights to a script. How do I ask you to delete pages from it?$q$ and answer = $q$Email [hello@actorslines.app](mailto:hello@actorslines.app) with the title and how the rights are yours. You do not need an account. We will look for pages from that script in the reports people have sent us, delete any we find and tell you when we have done so. We cannot see or delete scripts on people's own phones.$q$)
    + (select count(*) from public.features where slug = 'your-plays-are-yours' and description = $q$In the app, your scripts are stored on your phone. They are not uploaded to us unless you choose to send us pages that will not import. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.$q$)
    + (select count(*) from public.features where slug = 'your-plays-are-yours' and bullets @> jsonb_build_array($q$Scripts added in the app stay on your phone unless you choose to send us problem pages. We use those only to fix the problem, then delete them.$q$::text))
    + (select count(*) from public.front_page_sections where section_key = 'trust' and content -> 'lines' @> jsonb_build_array($q$In the app, your scripts stay on your phone unless you choose to send us pages that will not import. Android backup and speech recognition can involve Google.$q$::text)) = 7, 'run again: nothing is added twice or changed';
end $t$;
rollback;

begin;
update public.faq_items set answer = 'Robert''s own answer.' where question = $t$Where are my scripts kept?$t$;
update public.features set description = 'Robert''s own description.' where slug = 'your-plays-are-yours';
\i migrations/0059_wip255_script_wording.sql
do $t$ begin
  assert (select answer from public.faq_items where question = $q$Where are my scripts kept?$q$) = 'Robert''s own answer.', 'edit kept';
  assert (select description from public.features where slug = 'your-plays-are-yours') = 'Robert''s own description.';
  -- the other four database rows still change (no trust row here)
  assert (select count(*) from public.faq_items where question = $q$Where are my scripts kept?$q$ and answer = $q$In the app, on your phone. They are not uploaded to us, unless you choose to send us pages of a script that will not import properly. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.$q$)
    + (select count(*) from public.faq_items where question = $q$Can I delete my account?$q$ and answer = $q$Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board and any script pages you sent us in a report. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.$q$)
    + (select count(*) from public.faq_items where question = $q$My script will not import properly. Can you look at it?$q$ and answer = $q$Yes. In newer versions of the app, sign in and tap "Report this import" straight after the import. Pick the problem pages, 10 at most, and tell us what went wrong. A person looks at them. We do not give your pages to any online AI service or AI assistant, and we use them only to fix the problem you reported.

We delete the pages from our server 90 days after we close your report, and never later than 180 days after we receive it. System snapshots may hold a copy for up to 7 days more. You can withdraw a report at any time. Our [privacy policy](/privacy) has the details.

We cannot fix every script. Handwritten scripts, screenplays, scripts with two speakers side by side and scripts in non-Latin alphabets are not supported.$q$)
    + (select count(*) from public.faq_items where question = $q$I own the rights to a script. How do I ask you to delete pages from it?$q$ and answer = $q$Email [hello@actorslines.app](mailto:hello@actorslines.app) with the title and how the rights are yours. You do not need an account. We will look for pages from that script in the reports people have sent us, delete any we find and tell you when we have done so. We cannot see or delete scripts on people's own phones.$q$)
    + (select count(*) from public.features where slug = 'your-plays-are-yours' and description = $q$In the app, your scripts are stored on your phone. They are not uploaded to us unless you choose to send us pages that will not import. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.$q$)
    + (select count(*) from public.features where slug = 'your-plays-are-yours' and bullets @> jsonb_build_array($q$Scripts added in the app stay on your phone unless you choose to send us problem pages. We use those only to fix the problem, then delete them.$q$::text))
    + (select count(*) from public.front_page_sections where section_key = 'trust' and content -> 'lines' @> jsonb_build_array($q$In the app, your scripts stay on your phone unless you choose to send us pages that will not import. Android backup and speech recognition can involve Google.$q$::text)) = 4, 'the rest still apply';
end $t$;
rollback;
select 'script_wording.sql: all checks passed';
