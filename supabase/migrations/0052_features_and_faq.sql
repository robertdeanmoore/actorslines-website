-- WIP #326: Unified Features & FAQ tables, RLS policies (mirroring 0047_front_page_content.sql),
-- and idempotent seed data from live front-page bento copy + /features + /faq.

create table public.features (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) <= 100),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null check (char_length(trim(description)) between 1 and 600),
  bullets jsonb not null default '[]'::jsonb check (
    jsonb_typeof(bullets) = 'array' and jsonb_array_length(bullets) <= 20
  ),
  note text check (note is null or char_length(note) <= 300),
  show_on_front_page boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index idx_features_sort_order on public.features (sort_order);

create table public.faq_categories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index idx_faq_categories_sort_order on public.faq_categories (sort_order);

create table public.faq_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.faq_categories(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 300),
  answer text not null check (char_length(trim(answer)) between 1 and 4000),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index idx_faq_items_category_sort on public.faq_items (category_id, sort_order);

-- Privileges & RLS: public.features
revoke all on table public.features from public, anon, authenticated;
grant select on table public.features to anon, authenticated;
grant insert, update, delete on table public.features to authenticated;

alter table public.features enable row level security;

create policy "Public can view features"
  on public.features
  for select
  to anon, authenticated
  using (true);

create policy "Admin AAL2 can insert features"
  on public.features
  for insert
  to authenticated
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can update features"
  on public.features
  for update
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  )
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can delete features"
  on public.features
  for delete
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

-- Privileges & RLS: public.faq_categories
revoke all on table public.faq_categories from public, anon, authenticated;
grant select on table public.faq_categories to anon, authenticated;
grant insert, update, delete on table public.faq_categories to authenticated;

alter table public.faq_categories enable row level security;

create policy "Public can view faq categories"
  on public.faq_categories
  for select
  to anon, authenticated
  using (true);

create policy "Admin AAL2 can insert faq categories"
  on public.faq_categories
  for insert
  to authenticated
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can update faq categories"
  on public.faq_categories
  for update
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  )
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can delete faq categories"
  on public.faq_categories
  for delete
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

-- Privileges & RLS: public.faq_items
revoke all on table public.faq_items from public, anon, authenticated;
grant select on table public.faq_items to anon, authenticated;
grant insert, update, delete on table public.faq_items to authenticated;

alter table public.faq_items enable row level security;

create policy "Public can view faq items"
  on public.faq_items
  for select
  to anon, authenticated
  using (true);

create policy "Admin AAL2 can insert faq items"
  on public.faq_items
  for insert
  to authenticated
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can update faq items"
  on public.faq_items
  for update
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  )
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can delete faq items"
  on public.faq_items
  for delete
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

-- Seed public.features (idempotent on slug)
insert into public.features (slug, title, description, bullets, note, show_on_front_page, sort_order)
values
  (
    'importing-scripts',
    'Importing scripts',
    'Scan a paper script or import a PDF. Prefer just speaking it? No problem, one run and the whole script is transcribed from your words.',
    '[
      "Handles one page per scan or two pages per sheet (an A5 booklet opened flat).",
      "Fix any line the scanner misread, and teach the app your script''s layout.",
      "On some phones an optional AI check helps with uncertain lines (experimental)."
    ]'::jsonb,
    null,
    true,
    0
  ),
  (
    'hide-and-reveal',
    'Sophisticated hide and reveal',
    'Filter by My Lines, Cue-to-Cue and define Sections. Every line has an individual hide status so you can hide only what you''ve learned.',
    '[
      "You set how much is hidden, and it can differ from line to line.",
      "A running count shows how many of your lines are hidden."
    ]'::jsonb,
    null,
    true,
    1
  ),
  (
    'hear-other-characters',
    'Three ways to hear other characters',
    'On-device, downloadable natural voices, or self-tape recordings of your own; cached after generation to save your battery.',
    '[
      "Ten natural voices (four British) are a one-off download. Until you download them, the app uses your phone''s own voice.",
      "Blend voices to make your own, or record the other parts yourself (see [Selftape](#selftape))."
    ]'::jsonb,
    null,
    true,
    2
  ),
  (
    'scoring',
    'Helping you improve - scoring',
    'Every line and session gets a score. A heat-map for lines that need more work. a Line Review filter helps you focus on what needs polishing.',
    '[
      "Score a whole speech in one continuous take with a live accuracy readout.",
      "Speech may be processed by your phone''s speech service, which on some phones is Google''s (see our [privacy policy](/privacy))."
    ]'::jsonb,
    null,
    true,
    3
  ),
  (
    'built-for-theatre',
    'Built for theatre - script and more',
    'Add Entrances and Exits, lighting cues, stage directions, Notes and memory aids on any line.',
    '[
      "Mark entrances and exits with arrows and jump straight to your next line, entrance or exit.",
      "Keep printed pages aligned with page breaks and silent lighting cues.",
      "Attach notes or memory aids against any line, just as you would in pencil."
    ]'::jsonb,
    null,
    true,
    4
  ),
  (
    'script-analysis',
    'Develop your character - script analysis',
    'Connect your own AI subscription and query the script from within the app to help you find depth and nuance for your performance.',
    '[
      "Bring your own OpenRouter account so queries run against your own credits and chosen models.",
      "Every request is sent only over Zero Data Retention (ZDR) endpoints.",
      "Save and edit study reports in your library and jump from any citation straight to that line in Practice."
    ]'::jsonb,
    null,
    true,
    5
  ),
  (
    'sound-effects',
    'Sound effects - when audio matters',
    'Upload and place audio files where you need them for your practice; with tools to choose start, end and volume',
    '[
      "Attach short audio clips to any point in a scene so sound cues play automatically between lines.",
      "Trim start time and play length to the tenth of a second, with a smooth fade-out at the end.",
      "Audition cues in place and adjust cue volume up to 200% without leaving the editor."
    ]'::jsonb,
    null,
    true,
    6
  ),
  (
    'classics',
    '100 Classics ready to go',
    'Whether you are testing the app or genuinely performing a classic; no scans necessary for 100+ classics you instantly download and use',
    '[
      "Download classic plays straight into the app with scenes, characters and lines already structured (see the [Classics library](/classics)).",
      "Pick your character and start practising immediately without scanning or importing a script.",
      "Ideal for trying out reveal modes, voices and scoring before bringing in your own script."
    ]'::jsonb,
    null,
    true,
    7
  ),
  (
    'selftape',
    'Selftape',
    'Prefer a real voice to a synthetic one? Record your scene partners (or friends) reading their lines and run the scene with those recordings.',
    '[
      "Record scene partners'' cue lines on your phone and play those real recordings during Practice runs.",
      "Enable Selftape per play, with automatic fallback to synthesised voices for any unrecorded line.",
      "Filter recording sessions to missing lines only, cue-to-cue lines, or specific sections."
    ]'::jsonb,
    null,
    false,
    8
  ),
  (
    'your-plays-are-yours',
    'Your plays are yours',
    'In the app, your scripts are stored on your phone and are not uploaded to us. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.',
    '[
      "Scripts added in the app stay on your phone and are never uploaded to our servers.",
      "Export a personal backup or a character-neutral cast copy to share with fellow actors.",
      "Create a full zip archive including cover images, sound cues and recordings, and restore by merging or replacing."
    ]'::jsonb,
    null,
    false,
    9
  ),
  (
    'learn-lines-website',
    'Learn Lines on the website',
    'Members can also upload a script to the Learn Lines page on this site and practise in the browser. Scripts uploaded there are stored on our server, and can be shared with other members.',
    '[
      "Upload an exported play to practise your lines directly in a desktop or mobile browser.",
      "Scripts uploaded to Learn Lines are stored on our server so you can access them online.",
      "Share uploaded plays with other invited members for group line learning."
    ]'::jsonb,
    'Accounts are by invitation at present.',
    false,
    10
  )
on conflict (slug) do nothing;

-- Seed public.faq_categories and public.faq_items (idempotent: only when faq_categories is empty)
do $$
declare
  cat_getting uuid;
  cat_using uuid;
  cat_data uuid;
  cat_help uuid;
begin
  if not exists (select 1 from public.faq_categories) then
    insert into public.faq_categories (title, sort_order)
    values ('Getting it', 0)
    returning id into cat_getting;

    insert into public.faq_categories (title, sort_order)
    values ('Using it', 1)
    returning id into cat_using;

    insert into public.faq_categories (title, sort_order)
    values ('Your data', 2)
    returning id into cat_data;

    insert into public.faq_categories (title, sort_order)
    values ('Help', 3)
    returning id into cat_help;

    insert into public.faq_items (category_id, question, answer, sort_order)
    values
      -- Getting it (5)
      (
        cat_getting,
        'What is Actors Lines?',
        'A line-learning app for actors. You scan or import your script, then hide and reveal your lines, hear the other parts read aloud and see how each line went. It is made by You Never Know Productions.',
        0
      ),
      (
        cat_getting,
        'Which phones does it run on?',
        'Android. There is no iPhone version, and nothing is promised. If you want a one-off email if that changes, use the iPhone notify form on the [home page](/).',
        1
      ),
      (
        cat_getting,
        'How do I get the app?',
        'Actors Lines is not on Google Play yet. You can [apply to join the Android beta programme](/beta). I review applications and invite accepted applicants. Places are limited and applying does not guarantee one. The Android beta is open to people in the UK only for now (Google Play tester access is limited to the UK).',
        2
      ),
      (
        cat_getting,
        'How do I get an account?',
        'Accounts are by invitation for now, and sign-up is closed. If you would like an invitation, email [hello@actorslines.app](mailto:hello@actorslines.app).',
        3
      ),
      (
        cat_getting,
        'I forgot my password.',
        'Use "Forgot password" on the sign-in page. We email you a reset link.',
        4
      ),
      -- Using it (7)
      (
        cat_using,
        'How do I get my script in?',
        'Open the app, tap Import, then scan the pages with your camera or choose a PDF. A PDF usually works best, especially for a whole play. Check the result and fix any line the scanner misread before you save.',
        0
      ),
      (
        cat_using,
        'Does it work with any script?',
        'It reads most plain scripts and booklets, but print and scan quality vary, so always check the import. You can also teach it your script''s layout.',
        1
      ),
      (
        cat_using,
        'Who reads the other characters?',
        'The app does, in natural voices, one per character. Download the voice pack once; until then it uses your phone''s own voice. Or record the parts yourself in Selftape.',
        2
      ),
      (
        cat_using,
        'Does it listen to me?',
        'Yes. Say a line and it scores your accuracy, and a heat-map shows where you need more work. Your phone''s speech service does the listening and, depending on your phone, that may be Google''s. We do not receive your speech.',
        3
      ),
      (
        cat_using,
        'Does it need the internet?',
        'Some things do: signing in, downloading voices and speech models, checking for updates, and your phone''s speech service on some phones. I have not tested and do not promise a fully offline mode.',
        4
      ),
      (
        cat_using,
        'Can I use the website instead?',
        'Members can upload a script to Learn Lines on this site and practise in the browser. It is a lighter version of the app''s Practice screen.',
        5
      ),
      (
        cat_using,
        'How do I suggest a feature?',
        'Signed-in members can use the "Suggest an enhancement" form or vote on the enhancement board. See Support.',
        6
      ),
      -- Your data (7)
      (
        cat_data,
        'Where are my scripts kept?',
        'In the app, on your phone: they are not uploaded to us. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.',
        0
      ),
      (
        cat_data,
        'Does Google see my scripts?',
        'We do not upload your scripts to Google. When you say a line, your phone''s speech service may process your speech (see above). The scanner library the app uses (Google ML Kit) sends Google some device information, such as app version and error data, and Android backup, if you turn it on, saves your plays to your own Google account.',
        1
      ),
      (
        cat_data,
        'Can I back up or move my plays?',
        'Yes. Back up or export a play from the app and restore or share it on another phone.',
        2
      ),
      (
        cat_data,
        'Do you track me?',
        'This website sets no advertising or analytics cookies. In the app, anonymous usage data is off unless you turn it on in Settings.',
        3
      ),
      (
        cat_data,
        'What happens to my suggestions?',
        'Suggestions are processed by an AI service (provided through OpenRouter) to help us analyse them, and may be compared with other members'' suggestions. They do not oblige us to build anything. See the [privacy policy](/privacy).',
        4
      ),
      (
        cat_data,
        'Can I delete my account?',
        'Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board. Comments you wrote on other people''s requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.',
        5
      ),
      (
        cat_data,
        'Is it for children?',
        'No. Actors Lines is for adults, aged 18 and over.',
        6
      ),
      -- Help (2)
      (
        cat_help,
        'Who do I contact?',
        'Email [hello@actorslines.app](mailto:hello@actorslines.app). We aim to reply within 3 working days.',
        0
      ),
      (
        cat_help,
        'Who makes Actors Lines?',
        'Robert Dean Moore, trading as You Never Know Productions, Hadleigh, Essex.',
        1
      );
  end if;
end $$;

-- Post-condition privilege verification (mirrors 0047_front_page_content.sql)
do $$
declare
  tbl text;
begin
  foreach tbl in array array['public.features', 'public.faq_categories', 'public.faq_items'] loop
    if not has_table_privilege('anon', tbl, 'select')
       or has_table_privilege('anon', tbl, 'insert')
       or has_table_privilege('anon', tbl, 'update')
       or has_table_privilege('anon', tbl, 'delete')
       or has_table_privilege('anon', tbl, 'truncate')
       or has_table_privilege('anon', tbl, 'references')
       or has_table_privilege('anon', tbl, 'trigger') then
      raise exception '0052 post-condition: anon table privileges wrong on % - aborted', tbl;
    end if;

    if has_table_privilege('authenticated', tbl, 'truncate')
       or has_table_privilege('authenticated', tbl, 'references')
       or has_table_privilege('authenticated', tbl, 'trigger') then
      raise exception '0052 post-condition: authenticated excess table privileges on % - aborted', tbl;
    end if;
  end loop;
end $$;
