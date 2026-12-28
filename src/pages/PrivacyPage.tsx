import LegalTable from "../components/LegalTable";
import { LAST_UPDATED } from "../lib/legalMeta";
import { isNightTheme } from "../lib/theme";

// Night look: the al-legal rules in legal.css (unlayered, so they beat the legacy Tailwind colour
// utilities on the body text) restyle the page. Only the wrapper classes change.
const NIGHT_ARTICLE = "al-container al-container--prose al-doc al-legal";

// Text: pre-payment Privacy Policy v2 (Clarity 2026-11-14) with Holly's replacements (2026-11-14, PR 60 review
// 2026-11-16). No price, licence, refund or payment wording until payments launch.
// Markers "ROBERT-CONFIRM", "PR60" and the "-GOLIVE-GATE" markers flag sentences whose truth depends on an open item; see the PR description.

const P = "text-sm text-gray-700 mt-2";
const UL = "text-sm text-gray-700 mt-2 list-disc pl-6";

export default function PrivacyPage() {
  const night = isNightTheme();
  return (
    <article className={night ? NIGHT_ARTICLE : "prose max-w-3xl mx-auto bg-white rounded-xl shadow-sm p-8"}>
      <h1 className={night ? "al-page-title" : "text-2xl font-bold text-brand"}>Privacy Policy</h1>
      <p className={night ? "al-prose__meta" : "text-sm text-gray-500"}>Last updated: {LAST_UPDATED}</p>

      <h2 className="mt-6 font-semibold">Who we are</h2>
      <p className={P}>
        Actors Lines is made by Robert Dean Moore, trading as <strong>You Never Know Productions</strong>, a sole
        trader. In this policy &ldquo;we&rdquo; means him. We are the &ldquo;controller&rdquo; of your personal
        information under UK data protection law.
      </p>
      <ul className={UL}>
        {/* ROBERT-CONFIRM (ICO): the ICO register still shows 5 Lifstan Walk, Southend-On-Sea; Robert updates the entry. */}
        <li>Address: 12 Conifers, Hadleigh, Benfleet, Essex SS7 2JR</li>
        <li>
          Email: <a href="mailto:hello@actorslines.app">hello@actorslines.app</a>
        </li>
        <li>
          ICO: registered with the Information Commissioner&apos;s Office, registration reference ZA464293 (Mr Robert
          Dean Moore)
        </li>
      </ul>
      <p className={P}>
        If you want to see, correct or delete your information, email us at the support address above.
      </p>

      <h2 className="mt-6 font-semibold">What we collect, why, and our legal basis</h2>
      <LegalTable
        caption="What we collect, why, and our legal basis"
        head={["What", "Why", "Legal basis"]}
        rows={[
          [
            <>
              <strong>Account:</strong> email address, display name, password (stored hashed), when you last signed in
            </>,
            "To create and run your account, verify your email, reset your password",
            "Contract (providing the service you asked for)",
          ],
          [
            <>
              <strong>Two-factor details</strong> if you turn it on (authenticator setup held by our account service)
              and a <strong>&ldquo;trusted device&rdquo; record</strong> if you tick &ldquo;trust this device for 30
              days&rdquo;: a hashed token and your browser&apos;s user-agent text
            </>,
            "To keep your account secure",
            "Legitimate interests (account security)",
          ],
          [
            <>
              <strong>Access records:</strong> what access your account has, start and end dates, how it was given (for
              example by code or by us), and an audit trail of grants and redemptions
            </>,
            "To give you the features you are entitled to",
            "Contract",
          ],
          [
            <>
              <strong>Learn Lines scripts</strong> you upload to the website: title, your character name, the script
              text and your progress and bookmarks. If you share a script with another member, they can see it
            </>,
            "To provide the Learn Lines page",
            "Contract",
          ],
          [
            <>
              <strong>Enhancement requests, comments and votes</strong> you post on the site, plus any optional
              screenshot (up to 5 MB) or audio voice note (up to 5 minutes / 10 MB) you attach on the request form
            </>,
            "To run the enhancement board and plan improvements",
            "Contract / legitimate interests",
          ],
          [
            <>
              <strong>Support messages</strong> you send us (request messages), including any optional screenshot (up to
              5 MB) or audio voice note (up to 5 minutes / 10 MB) attached to a request. The text of a request is
              processed by an AI service (via OpenRouter) and may be compared with other members&apos; requests; if you
              attach an audio voice note, it is downloaded to our server (NAS) for local transcription and the transcript
              (with email addresses and phone numbers removed) is evaluated by Anthropic (Claude Haiku) to produce a
              triage summary. Screenshots are not sent to any AI service
            </>,
            "To answer you",
            "Legitimate interests; contract",
          ],
          [
            <>
              <strong>Reports you send from the app</strong> (&ldquo;Report a problem&rdquo;, for signed-in members): the
              subject, description and type of report, an optional screenshot (up to 5 MB), an optional audio voice note
              (up to 5 minutes / 10 MB), and, if you leave &ldquo;Include app details&rdquo; on, the app version, your
              phone&apos;s make and model and its Android version. The report is linked to your account. The text of the
              report is processed by an AI service (via OpenRouter); if you attach an audio voice note, it is downloaded
              to our server (NAS) for local transcription and the transcript (with email addresses and phone numbers
              removed) is evaluated by Anthropic (Claude Haiku) to produce a triage summary. Screenshots and app
              details are not sent to any AI service. Only I and anyone I authorise as an admin can see the attachments
            </>,
            "To read your report, answer you and fix problems",
            "Legitimate interests; contract",
          ],
          [
            <>
              <strong>Optional anonymous app usage data</strong> (only if you turn it on in the app; see the app section)
            </>,
            "To see which features are used",
            "Consent",
          ],
          [
            <>
              <strong>Script problem reports</strong> you choose to send from the app (&ldquo;Report this import&rdquo;,
              for signed-in members): pictures of the pages you pick (10 at most), the text the app read from them and
              how it split that text into lines, the import settings and layout used, the character names in that
              play&apos;s cast list, each page&apos;s number, the problems you ticked, the app&apos;s scan checks and line
              counts, the title and edition, your description, the app version, your phone&apos;s make
              and model and its Android version. The report is linked to your account. See &ldquo;Script problem
              reports&rdquo; below
            </>,
            "To find and fix the import problem you reported, and to tell you the outcome",
            "Consent",
          ],
          [
            <>
              <strong>Recognition problem reports</strong> you choose to send from older versions of the app, with the
              short snippet of text you see and confirm before sending
            </>,
            "To improve script reading",
            "Consent",
          ],
          [
            <>
              <strong>Invitation:</strong> your email address and a single-use invitation link with an expiry date
            </>,
            "To invite you to make an account. We got your address from you when you asked, or from the person who suggested you",
            "Legitimate interests",
          ],
          [
            <>
              <strong>Beta application:</strong> name, reason, email, Google account email, town, actor type, company
              membership and name, and the date and time you agreed to this notice
            </>,
            "To review your application, write to you about it and, if accepted, add you to the Google Group that I use for the Google Play testers list, and send that group occasional emails about beta releases. You can leave the group at any time",
            "Consent",
          ],
          [
            <>
              <strong>Emails you send us</strong> to hello@actorslines.app, including asking for an invitation, asking
              to be told when the Android app is on Google Play, or asking us to change the iPhone notify list. They
              pass through Cloudflare (which forwards them) and arrive in a Gmail mailbox run by Google; we reply using
              Brevo
            </>,
            "To reply, keep a record and, if you asked, tell you once when the Android app is on Google Play",
            "Legitimate interests",
          ],
          [
            <>
              <strong>Waiting-list email</strong> if you join the iPhone notify list
            </>,
            "To tell you once if an iPhone version becomes available",
            "Consent",
          ],
          [
            <>
              <strong>Technical data:</strong> your IP address and browser details are seen by our hosting and security
              providers when you visit or sign in
            </>,
            "To run, secure and protect the site against abuse",
            "Legitimate interests",
          ],
        ]}
      />
      {/* TRIAL-USED-GOLIVE-GATE: the free-trial record paragraph and the "Free-trial record" retention bullet are true
          once migration 0028 is applied (trial_used table, keyed email hash, 24-month purge). Never call the hash
          anonymous (Holly 2026-11-17). */}
      <p className={P}>
        <strong>Free-trial record.</strong> When your free trial starts we store a one-way coded version of your email
        address (a keyed hash) and the start date. If you delete your account we keep that code and date, for 24
        months from the trial start, then delete them. We do this to stop the free trial being used again by deleting
        and re-creating an account (our legitimate interest in preventing abuse). The code is not your email address
        and cannot be read back as one without a secret key that we hold, but because we could match it against an
        address, we treat it as personal information. You can object by emailing{" "}
        <a href="mailto:hello@actorslines.app">hello@actorslines.app</a>.
      </p>
      <p className={P}>
        <strong>Licence record.</strong> If you delete your account we also keep a record of the licence itself (type,
        dates and status) with your identity removed.
      </p>
      <p className={P}>
        You need to give us an email address and password to have an account. Without them we cannot provide it.
        Everything else is optional unless the table says it is needed to give you a feature you ask for.
      </p>
      {/* OPENROUTER-GOLIVE-GATE: this paragraph and the OpenRouter rows describe request analysis through OpenRouter
          (hosts chosen from an approved list). True only after the OpenRouter triage build is live. Retention and training claims
          about OpenRouter or its hosts were removed 2026-12-13 (Holly F5/C4: ZDR and DPA unproved); do not reinstate them
          without Holly's proof (dashboard ZDR-only, DPA saved, served-provider record). */}
      <p className={P}>
        We do <strong>not</strong> sell your information and do not use it for marketing. We do not use automated
        decision-making that has legal effects on you. Enhancement requests, and the subject and description of reports sent from the app, are analysed by an automated AI service
        (provided through OpenRouter and the AI model hosting providers it chooses from an approved list, which may be outside the UK, including the United States and Asia) to produce
        development reports, and may be compared with other members&apos; requests during that analysis (see &ldquo;Who else handles your
        information&rdquo;). If you attach an audio voice note to a request or report (on the website or from the app),
        we download the recording to our own server (NAS) in the UK to transcribe it locally; the transcript, with email
        addresses and phone numbers removed first, is then evaluated by Anthropic (Claude Haiku) to produce a triage
        summary. Screenshots and app details are never sent to any AI service. Script problem
        reports (&ldquo;Report this import&rdquo;) are an exception to the AI analysis above: the pages, the text read
        from them and your description are not sent to any online AI service.
      </p>

      <h2 className="mt-6 font-semibold">What the Actors Lines app sends</h2>
      <p className={P}>
        Your scripts, recordings and notes are stored on your phone. The app does not upload them to us unless you
        choose to send us something: a report with an attachment (see &ldquo;Reports from the app&rdquo; below), or
        pages of a script that will not import properly (see &ldquo;Script problem reports&rdquo; below). Older versions
        of the app can also send a short piece of script text in a recognition problem report, which you see and confirm
        first. If you optionally connect your own OpenRouter account for Script Analysis, only the selected script
        context is sent directly from your phone to OpenRouter (never to us). (The separate Learn Lines page on the
        website is different: scripts you upload there are stored on our server, as the table above says.) The app
        connects to the internet to:
      </p>
      <ul className={UL}>
        <li>
          sign you in and check what access your account has (your email and password go to our account service,
          Supabase; redeeming a code sends the code; the sign-in screen shows a Cloudflare Turnstile check to confirm
          you are not a bot, which loads from our website and Cloudflare);
        </li>
        <li>download voice and speech models from public GitHub releases when you ask (only the download request is sent);</li>
        <li>
          use your phone&apos;s own speech service to score your lines: usually the default Android recogniser, which
          may send your speech to its provider (for example Google) to be processed online, or an optional offline
          speech model you can download. We ask the phone&apos;s service to work offline where it can, but that is a
          request, not a guarantee. The app asks for the microphone permission for this. How the phone&apos;s service
          handles your audio is governed by its provider, not by us. We do not receive it, unless you choose to attach an
          audio file to a report (see &ldquo;Reports from the app&rdquo; below);
        </li>
        <li>
          <strong>Script Analysis (optional, Bring Your Own Key via OpenRouter):</strong> if you choose to connect
          your own OpenRouter account and run a Script Analysis query, only the selected script context and your prompt
          are sent directly from your device to OpenRouter (never to Actors Lines servers). Every request enforces
          Zero Data Retention (<code>zdr: true</code>, <code>data_collection: &quot;deny&quot;</code>, with
          ZDR-verified failover only). OpenRouter describes ZDR endpoints as ones that do not train on or retain
          prompts; we ask for these endpoints on every request but cannot check what each host does. This is also
          subject to your OpenRouter account privacy settings (at{" "}
          <a href="https://openrouter.ai/settings/privacy" target="_blank" rel="noopener noreferrer">
            openrouter.ai/settings/privacy
          </a>
          , selecting <strong>ZDR only</strong> avoids OpenRouter&apos;s default <em>Allow Safety Retention</em> up
          to 90 days for flagged prompts, and client flags cannot override user-enabled account prompt logging).
          Optional web research for historical or dramatic context is off by default.
        </li>
        <li>
          check for app updates and a small public status file, currently hosted on GitHub (we send no account or
          personal data, but GitHub, like any web host, sees your phone&apos;s IP address and request details);
        </li>
        <li>
          send anonymous usage data, <strong>only if you turn it on</strong> (off by default). It contains which
          features you use, how often and how long, your app settings, the app version, your phone&apos;s make, model and Android version and a random identifier not
          linked to your name, email or account. You can reset or switch it off at any time;
        </li>
        <li>
          send a report you write yourself, or a script problem report with pages you pick,{" "}
          <strong>only when you tap Send</strong> (see &ldquo;Reports from the app&rdquo; and &ldquo;Script problem
          reports&rdquo; below).
        </li>
      </ul>
      <h3 className="mt-4 font-semibold">Reports from the app</h3>
      {/* APP-REPORT-GOLIVE-GATE: true once migrations 0040-0042 are applied and the submit-request-app and dispatch
          functions and the lifecycle purge are deployed (website docs/features/app-reports-and-retention.md). */}
      <p className={P}>
        When you are signed in, the app can send us a report (&ldquo;Report a problem&rdquo;), and the website request
        form (<code>/requests/new</code>) also lets you attach files. Nothing is sent until you tap Send or Submit. A
        report has a subject, a description and a type, and you can add one optional screenshot (up to 5 MB) and one
        optional audio voice note (up to 5 minutes / 10 MB). If you leave &ldquo;Include app details&rdquo; on in the
        app, it also carries the app version, your phone&apos;s make and model and its Android version. The report is
        linked to your account. It is stored in our database and file storage at Supabase. Screenshots and audio files
        are kept private: only I and anyone I authorise as an admin can open them.
      </p>
      <p className={P}>
        The subject and description are analysed by an AI service (via OpenRouter), with email addresses and phone
        numbers removed first, as described in &ldquo;Who else handles your information&rdquo;. If you attach an audio
        voice note, we download it to our own server (NAS) to transcribe it locally (using <code>faster-whisper</code>)
        and send the transcript—with email addresses and phone numbers removed first—to Anthropic (Claude Haiku) to
        produce a triage summary. Your screenshot and app details are <strong>not</strong> sent to any AI service, and
        the audio file itself is never sent to OpenRouter or Anthropic.
      </p>
      <p className={P}>
        <strong>Please do not attach anything private.</strong> A screenshot or recording may show or capture other
        people, their names or voices, or script content that you are not allowed to share. If a script will not import
        properly, please use &ldquo;Report this import&rdquo; in the app instead of attaching a screenshot of a page: it
        has its own rules, set out below. An audio file is sent as it is,
        including any title or other details stored in the file. We keep attachments for the period in &ldquo;How long
        we keep it&rdquo;.
      </p>
      <p className={P}>
        The app uses Google&apos;s ML Kit libraries for document scanning, text recognition and the on-device AI. Your
        scans and text are processed on the phone, but ML Kit sends Google information such as device details, app
        version, performance and error data and installation identifiers (see Google&apos;s ML Kit data disclosure).
      </p>
      <p className={P}>
        <strong>Android backup.</strong> If Android&apos;s backup is on, Android copies the app&apos;s data (your plays,
        scripts and notes) to your own Google account. We cannot see it. Your sign-in details and access record, your
        anonymous usage ID, your OpenRouter API key (<code>openrouter.preferences_pb</code>, stored encrypted on your
        device), and your voice recordings are left out of Google cloud backup and device-to-device transfer, so after
        a restore or transfer you sign in and reconnect OpenRouter again, and your recordings are not restored from
        Google backup. If you move to a new phone using Android&apos;s phone-to-phone transfer, recordings may be
        copied across.
      </p>

      <h3 className="mt-4 font-semibold">Script problem reports</h3>
      {/* SCRIPT-REPORT-GOLIVE-GATE (WIP #255 P8): true only once P8.2 to P8.6 are live and the deletion drill has passed.
          Must be live before the app version that has "Report this import" reaches users (Holly C14). */}
      <p className={P}>
        If a scanned or photographed script does not import properly, newer versions of the app let you send us the
        problem pages (&ldquo;Report this import&rdquo;). You pick the pages, 10 at most, and see each one before you
        send it. Nothing is sent until you tick both boxes and tap Send. The table above lists what the report
        contains. Nothing from pages you did not pick is sent.
      </p>
      <p className={P}>
        <strong>Who sees your pages.</strong> A person looks at them: me, or an admin I have authorised. We do not give
        your pages, the text read from them or your description to any online AI service or AI assistant. We may run
        text-reading software on our own server to repeat the problem. We may use AI tools to write the fix. They work
        from my own description of the fault, which may mention the title, a made-up example and simple counts, not from
        your report.
      </p>
      <p className={P}>
        <strong>What we use them for.</strong> Only to find and fix the problem you reported. The fix goes into the app,
        so it may help other people too. We do not keep your pages as test material.
      </p>
      <p className={P}>
        <strong>Where they go.</strong> The report first goes to private storage at Supabase in London. If we can see
        there that the scan needs redoing, or that we cannot support the script, we delete the pages and tell you.
        Otherwise we copy them to our own server (NAS) in the UK, without your name, email address or account details, and delete the website
        copy once the copy on our server is safe. The copy on our server carries your report number, so we can still
        delete it if you ask. A page can also name or identify someone by itself, so please leave out or cover names,
        contact details and handwriting. If someone else&apos;s details reach us on a page by mistake, our legal basis is
        our legitimate interest in finding the fault, and we delete that page when we notice.
      </p>
      <p className={P}>
        <strong>On your phone.</strong> The app keeps a private copy of your last import so that you can report it. It
        is left out of Android backup, and is deleted when the report is sent, when you start another import, when you
        sign out, when another account signs in, or the next time you use the app once the copy is 7 days old,
        whichever comes first.
      </p>
      <p className={P}>
        <strong>Changing your mind.</strong> You can withdraw a report at any time. Open it in the app, or under My
        requests on this website, and choose Withdraw, or email <a href="mailto:hello@actorslines.app">hello@actorslines.app</a> from the
        address on your account with the report number. We then delete your description, and the pages from the website
        and from our server, normally within a day. A fix already made stays in the app. How long we keep them otherwise is in &ldquo;How long we keep it&rdquo;.
      </p>
      <p className={P}>
        <strong>If the script is yours, or you are named on a page.</strong> If you own the rights to a script, or a page
        shows your personal details, and you think someone has sent it to us, email{" "}
        <a href="mailto:hello@actorslines.app">hello@actorslines.app</a> with the title. You do not need an account. We
        will look for it, delete any pages we find and tell you when we have done so.
      </p>

      <h2 id="beta" className="mt-6 font-semibold">The Actors Lines beta programme</h2>
      {/* BETA-RETENTION-GOLIVE-GATE: the 12-month and approved-without-account retention lines here and in "How long we keep it"
          are true only once the G1 retention migration is applied and the purge function deployed (WIP #269, Holly M1/M2). */}
      <p className={P}>
        If you apply to join the beta programme, I ask for your name, why you would like to join, your email address,
        the Google account email on your Android phone, your town or city, whether you are a professional or amateur
        actor, whether you belong to a company (and its name if you do), and I record the date and time you agreed to
        this notice. I use these details to read and decide on your application and to write to you about it. Applying
        is how you tell me you are interested, and it does not guarantee you a place: places are limited and I may say
        no. If I can offer you a place, I email you.
      </p>
      <p className={P}>
        I and anyone I authorise as an admin can read your application in my admin area. Your details are held for me by
        the services that run Actors Lines (Supabase for the database, Brevo to send you email, and Cloudflare for the
        website and the security check on the form), as set out in &ldquo;Who else handles your information&rdquo;. If
        an admin corrects your details, a record of the change is kept (the old and new value, when it was made and by
        which admin) with your application, and it is deleted when your application is deleted. I
        use the Google account email only for the beta: if I accept you, I add it to a Google Group that only I can see,
        so that Google Play can recognise you as a tester and your phone can install the beta, and so that I can send
        the group occasional emails about beta releases. You can leave the group at any time. Google handles that
        email under its own terms. If you withdraw your application or ask me to delete it, I also remove you from
        the Group.
      </p>
      <p className={P}>
        <strong>How long I keep it.</strong> If I reject your application, I delete your details 6 months after I decide.
        If your application is pending or you withdraw it, I delete it 12 months after it last changed (usually the
        day you applied or withdrew). If I accept you, I keep your application until you delete your account; if you
        never accept my invitation, I delete it 12 months after I accepted you. You can ask me to delete your application at
        any time by emailing <a href="mailto:hello@actorslines.app">hello@actorslines.app</a>, and I will do it. My lawful
        basis is your consent, which you can withdraw in the same way.
      </p>

      <h2 className="mt-6 font-semibold">Who else handles your information (processors)</h2>
      <p className={P}>
        Most act on our instructions. Google (Gmail, Google Groups and Google Play for the beta tester list, and your phone&apos;s Google services) and GitHub (when it records
        visits to public files) decide for themselves how they handle what they see.
      </p>
      {/* Supabase London claim: project region eu-west-2 confirmed live by Slog 2026-12-13. */}
      {/* OPENROUTER-GOLIVE-GATE (processors row below): true only after the OpenRouter triage build is live.
          After PR 70 triage runs in the dispatch edge function and calls OpenRouter
          directly (no GitHub trigger), so GitHub has its own row for model downloads and the public status file (IP logs). Anthropic removed for the request-analysis role only; re-add if Anthropic is
          used for anything else with member data (it must not be). */}
      <LegalTable
        caption="Who else handles your information"
        head={["Who", "What they do", "Data", "Where"]}
        rows={[
          [
            <strong key="c">Cloudflare</strong>,
            "Website hosting and delivery; Turnstile bot check on sign-in, registration and request forms; receives emails sent to hello@actorslines.app and forwards them to our mailbox",
            "Visitor IP and browser data; Turnstile signals; the sender address, content and headers of emails to hello@",
            "Global network, including the United States",
          ],
          [
            <>
              <strong>Google</strong> (Gmail, and Google Groups for the beta tester list)
            </>,
            "Receives the emails Cloudflare forwards from hello@actorslines.app, and holds our replies, in a personal Google account used by the site's owner. If you are accepted into the beta programme, it also holds a Google Group, visible only to the site's owner, containing your Google account email so that Google Play can recognise you as a tester and the group can receive occasional emails about beta releases. Google decides how it handles that account under its own terms; it is not acting on our instructions",
            "Sender address, content, headers, our replies; for beta testers, the Google account email you gave us",
            "Google's servers worldwide, including the United States",
          ],
          [
            <strong key="b">Brevo</strong>,
            "Sends our emails (verification, password reset, account warnings, invites, notify list) and relays our replies from hello@",
            "Your email address, and the message, subject and send details",
            "European Union (France and Belgium). Brevo's group and sub-processors may also handle data in the United States and India under Brevo's data processing agreement",
          ],
          [
            <strong key="s">Supabase</strong>,
            "Database, sign-in, file and functions hosting",
            "All account, access, script, request, report (including attachments, and script pages until we have moved or deleted them) and notify data above",
            "London, United Kingdom, with some support or sub-processor access possible from elsewhere",
          ],
          [
            <>
              <strong>OpenRouter</strong> (AI routing service) and the AI model hosting provider it uses
            </>,
            "The text of a request you submit is passed, with email addresses and phone numbers removed first, through OpenRouter (an AI routing service) to an AI model run by one of several AI model hosting providers from an approved list, which may be outside the UK, including the United States and Asia. It is sent from our database and functions service (Supabase). How long the host keeps the text, and whether it uses it for anything else, is governed by that host's and OpenRouter's own terms; OpenRouter or the host may keep content, for example for abuse and safety screening. The text may be compared with other members' requests. Screenshots, script problem reports, audio voice notes and app details are never sent to OpenRouter",
            "The text of your request or report (email addresses and phone numbers are removed first)",
            "Outside the UK, including the United States and Asia, depending on the host used",
          ],
          [
            <>
              <strong key="a">Anthropic</strong> (Claude Haiku)
            </>,
            "If you attach an audio voice note to a request or report (on the website or from the app), we download the recording to our own server (NAS) in the UK to transcribe it locally using faster-whisper, remove email addresses and phone numbers from the transcript, and send only that redacted transcript to Anthropic's Claude Haiku API to produce a triage summary. The audio file itself, screenshots and app details are never sent to Anthropic. How long Anthropic keeps API inputs, and whether it uses them for anything else, is governed by Anthropic's own terms",
            "The text transcript of your audio voice note (with email addresses and phone numbers removed first)",
            "Outside the UK, mainly the United States",
          ],
          [
            <strong key="g">GitHub</strong>,
            "Hosts the public voice and speech model downloads and the small status file the app checks. It sees your phone's IP address and request details when the app fetches them",
            "IP address and request details only; no account, script or request data",
            "Outside the UK, mainly the United States",
          ],
          [
            <>
              <strong>Google</strong> (via your phone)
            </>,
            "Speech recognition, ML Kit, Android backup, app updates",
            "See the app section",
            "Your device and Google",
          ],
        ]}
      />
      <p className={P}>
        Some of these providers are outside the UK, mainly in the United States. Where your information goes outside the
        UK, the provider relies on a UK-approved safeguard: the UK Data Bridge (the UK extension to the Data Privacy
        Framework) where the provider is certified, or the International Data Transfer Addendum to the EU standard
        contractual clauses (Cloudflare, Supabase, GitHub, Brevo&apos;s data processing agreement). Our AI model hosts (via OpenRouter) are chosen from an approved list and may be in the United States or Asia, and Anthropic processes redacted voice-note transcripts in the United States. We send them only text with email addresses and phone numbers removed first; we have not verified each host&apos;s, OpenRouter&apos;s, or Anthropic&apos;s transfer safeguard separately. Google (Gmail)
        uses its own safeguards under its terms. Videos are explained in the &ldquo;Videos&rdquo; section below.
      </p>

      <h2 className="mt-6 font-semibold">How long we keep it</h2>
      {/* PR60: the 12-month lines for usage data, recognition reports and support threads are true only once
          migration 0027 is applied, the lifecycle function is redeployed and one purge run has succeeded. */}
      {/* PR60-FOLLOW-UP: the "removed within 90 days" lines (trusted devices, invitations) need Holly's follow-up purge migration. */}
      <ul className={UL}>
        {/* INACTIVITY-LICENCE-EXEMPT-GOLIVE-GATE: this sentence is true only once the DEF190(b) exemption (index.ts, active non-trial licence, stamps cleared, clock from licence end) is deployed and Slog has checked it. Until then the previous wording stays. */}
        <li>
          <strong>Account and Learn Lines data:</strong> until you delete your account (Profile page, which deletes your
          account details, scripts and votes, except the free-trial record and licence record described above; see the next line for requests and comments) or the account has had no sign-in, on the website or in the app, for 6
          months and has no current licence. An account with a current licence (not a free trial) is not deleted for
          inactivity while the licence lasts; if the licence ends, the 6 months are counted from the day it ended or your
          last sign-in, whichever is later. We email a warning after about 5 months and a final reminder about 2 weeks later. Anonymous
          usage data is not linked to your account, so deleting your account does not remove it; it is deleted after 12
          months (see below).
        </li>
        {/* TRIAL-CHECK-GOLIVE-GATE: true once migration 0030 is applied (fail-closed trial check writes the
            internal ID and time on a check fault; the note is removed with the account). */}
        <li>
          <strong>Free-trial check records:</strong> if we cannot check whether an address has already had a free trial
          (a rare technical fault), we give no trial and keep a note of your account&apos;s internal ID and the time, with
          no name or email, so that we can fix it. It is deleted when you delete your account or it is deleted for
          inactivity.
        </li>
        <li>
          <strong>Requests, comments and votes:</strong> until you delete your account or it is deleted for inactivity.
          Deleting it deletes your requests, including any on the public board and the comments others made on them, the
          message threads on them, and the notes our AI service and we wrote about them. Votes you cast are deleted.
          Comments you wrote on other people&apos;s requests stay on the board without your name.
        </li>
        <li>
          <strong>Trusted-device records:</strong> expire after 30 days and are removed within 90 days.
        </li>
        <li>
          <strong>Waiting list:</strong> deleted if you do not confirm within 30 days; deleted no later than 12 months
          after signup; deleted at once when you unsubscribe.
        </li>
        <li>
          <strong>Anonymous usage data and recognition reports:</strong> deleted after 12 months from collection.
        </li>
        <li>
          <strong>Requests and reports with attachments (app and website):</strong> the request or report text follows the
          requests line above. If you attach an audio voice note, we delete the originating audio file immediately once we
          have reviewed the transcript and confirmed expunge, or otherwise purge it with closed requests; any remaining
          attachments (screenshots, and any audio files not already expunged) are deleted about 90 days after we close
          the request or report, or when you delete your account; our daily clean-up removes the files, so a file can
          remain for up to a day after that. While a request or report is open we keep its attachments unless already
          expunged. Pages in script problem reports have their own rule, next.
        </li>
        <li>
          <strong>Pages in script problem reports</strong> (page pictures, the text read from them, layout and character
          names): the website copy is deleted once the copy on our own server is safe, or at once if we turn the report down
          at that stage. The copy on our server is deleted 90 days after we close your report. Neither copy is kept
          later than 180 days after we receive the report. If you withdraw the report or delete your account,
          we delete both copies, normally within a day. System snapshots may hold a copy for up to 7 days after any of
          these. We keep only the report number and the date of deletion, for up to 12 months, so that our server knows
          to delete its copy. The title, your description and our messages are kept like any other report (see above and
          below), except that withdrawing a report also deletes your description.
        </li>
        <li>
          <strong>Support messages:</strong> the messages on a request thread are deleted 12 months after we close the
          request. Threads on open requests are kept while we are helping you.
        </li>
        <li>
          <strong>Invitations:</strong> until used or expired, then removed within 90 days. Deleting your account does
          not remove an invitation record sooner.
        </li>
        <li>
          <strong>Beta applications:</strong> rejected, deleted 6 months after I decide; pending or withdrawn, deleted 12
          months after the application last changed; accepted, kept until you delete your account, or deleted 12 months
          after acceptance if you never accept my invitation. See &ldquo;The Actors Lines beta programme&rdquo; above.
        </li>
        <li>
          <strong>Emails to us:</strong> while we help you, then deleted within 12 months. Invitation requests we do not
          act on are deleted within 3 months. If you ask to be told when the Android app is on Google Play, we keep your
          email until we have told you, or for 12 months, whichever is first.
        </li>
        <li>
          <strong>Email logs at Brevo:</strong> Brevo keeps delivery records (recipient, subject, send time) for us as
          our processor. We do not control a fixed period beyond our account settings; ask us to delete yours.
        </li>
        {/* TRIAL-USED-GOLIVE-GATE: true once migration 0028 is applied. */}
        <li>
          <strong>Free-trial record:</strong> a coded version of your email address and the trial start date, kept for
          24 months from the trial start, even if you delete your account; then deleted.
        </li>
      </ul>

      <h2 className="mt-6 font-semibold">Your rights</h2>
      <p className={P}>
        You can ask to see, correct, delete or restrict your information, to move it to another service, and to object
        to our use of it where we rely on legitimate interests. Where we rely on consent, you can withdraw it at any
        time. Email us. We reply within one month. You can delete your account yourself from your Profile page.
      </p>
      <p className={P}>
        If you are unhappy, tell us first. You can also complain to the Information Commissioner&apos;s Office:
        ico.org.uk, 0303 123 1113.
      </p>

      <h2 className="mt-6 font-semibold">Cookies and local storage</h2>
      <p className={P}>
        The website sets <strong>no advertising or analytics cookies</strong> and we run no analytics script (our
        security policy only allows scripts from our own site and Cloudflare Turnstile). What it does store in your
        browser:
      </p>
      <ul className={UL}>
        <li>
          <strong>Sign-in session</strong> (local storage, set by our account library) so you stay signed in. Strictly
          necessary.
        </li>
        <li>
          <strong>Trusted-device token</strong> (local storage key <code>av_trusted_device</code>), only if you choose
          &ldquo;trust this device for 30 days&rdquo;.
        </li>
        <li>
          <strong>Cloudflare Turnstile</strong> may set its own cookie or storage while it checks you are not a bot.
        </li>
        <li>
          Our separate content-editing tool (admins only) sets short-lived secure cookies to sign in to GitHub.
          Visitors never get these.
        </li>
      </ul>
      <p className={P}>
        We do not show a cookie banner because we set no advertising or analytics cookies. If we add analytics later we
        will ask first.
      </p>

      <h2 className="mt-6 font-semibold">Age</h2>
      <p className={P}>
        Actors Lines is for adults only (18 and over). We do not check ages, and we do not knowingly collect
        information from anyone under 18. If you think a child has given us information, email us and we will delete
        it.
      </p>

      <h2 className="mt-6 font-semibold">Videos</h2>
      <p className={P}>
        Tutorial videos, when shown, are hosted by YouTube. Videos use a click-to-play preview, so nothing is requested from
        YouTube until you press play. When you do, the video loads from YouTube&apos;s privacy-enhanced domain
        (youtube-nocookie.com), YouTube receives your IP address and device details, and YouTube may set cookies or
        similar identifiers on your device. We do not receive that information. YouTube&apos;s use of it is covered by
        Google&apos;s privacy policy. If you would rather not use YouTube, the same topics are covered in our help
        articles.
      </p>

      <h2 className="mt-6 font-semibold">Security</h2>
      <p className={P}>
        Passwords are stored hashed, connections are encrypted, and we offer two-factor authentication on your Profile
        page. No system is perfectly secure. We will tell you and the ICO if a breach puts your rights at risk.
      </p>

      <h2 className="mt-6 font-semibold">Changes</h2>
      <p className={P}>
        We will update this page and its date when things change, and email registered members about material changes.
      </p>
    </article>
  );
}
