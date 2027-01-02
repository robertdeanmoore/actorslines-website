import LegalTable from "../components/LegalTable";
import { LAST_UPDATED } from "../lib/legalMeta";
import { isNightTheme } from "../lib/theme";

// Night look: the al-legal rules in legal.css (unlayered, so they beat the legacy Tailwind colour
// utilities on the body text) restyle the page. Only the wrapper classes change.
const NIGHT_ARTICLE = "al-container al-container--prose al-doc al-legal";

// Text: simplified, durable Privacy Policy (WIP #343, Clarity 2026-12-31, Holly §5) preserving all
// ADR-0159, ADR-0184, and origin/main legal commitments (licence record, beta audit log, beta emails,
// website/app inactivity). No price, licence, refund or payment wording until payments launch.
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
        If you want to see, correct or delete your information, email us at the address above.
      </p>

      <h2 className="mt-6 font-semibold">What we collect, why, and our legal basis</h2>
      <LegalTable
        caption="What we collect, why, and our legal basis"
        head={["What", "Why", "Legal basis"]}
        rows={[
          [
            <>
              <strong>Account:</strong> email address, display name, password (stored hashed), last sign-in time
            </>,
            "To create and run your account, verify your email and reset your password",
            "Contract (providing the service you asked for)",
          ],
          [
            <>
              <strong>Account security:</strong> two-factor authenticator setup (if enabled) and a &ldquo;trusted
              device&rdquo; token with browser details (if you choose to trust a device for 30 days)
            </>,
            "To keep your account secure",
            "Legitimate interests (account security)",
          ],
          [
            <>
              <strong>Access records:</strong> what access or licence your account has, start and end dates, how it was
              granted, and an audit trail
            </>,
            "To give you the features you are entitled to",
            "Contract",
          ],
          [
            <>
              <strong>Learn Lines scripts</strong> uploaded to the website: title, character name, script text,
              progress and bookmarks (visible to another member only if you share a script with them)
            </>,
            "To provide the Learn Lines page",
            "Contract",
          ],
          [
            <>
              <strong>Enhancement requests, support messages, comments, votes and app problem reports:</strong> the text
              you submit, any optional screenshot or audio voice note you attach, and (if enabled in the app) your app
              version, phone model and Android version. Reports and requests are linked to your account
            </>,
            "To answer you, fix problems, run the enhancement board and plan improvements",
            "Contract / legitimate interests",
          ],
          [
            <>
              <strong>Optional anonymous app usage data</strong> (off by default; see the app section)
            </>,
            "To see which features are used",
            "Consent",
          ],
          [
            <>
              <strong>Recognition problem reports</strong> you choose to send from the app, with the short text snippet
              you review and confirm before sending
            </>,
            "To improve script reading",
            "Consent",
          ],
          [
            <>
              <strong>Invitations:</strong> your email address and a single-use invitation link with an expiry date
            </>,
            "To invite you to create an account (from your request or a referrer)",
            "Legitimate interests",
          ],
          [
            <>
              <strong>Beta applications:</strong> name, reason, email, Google account email, town/city, actor type,
              company membership/name, and notice agreement timestamp
            </>,
            "To review your application, contact you, if accepted add you to the Google Group used for Google Play testing, and send that group occasional emails about beta releases. You can leave the group at any time",
            "Consent",
          ],
          [
            <>
              <strong>Emails you send us</strong> (hello@actorslines.app), including invitation or Google Play
              notification requests
            </>,
            "To reply, keep a record and notify you once if requested",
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
              <strong>Technical and security data:</strong> IP address, browser/device details and routine service logs
              seen by our hosting and security systems when you visit or sign in
            </>,
            "To run, secure, monitor and protect the service against abuse and faults",
            "Legitimate interests",
          ],
        ]}
      />
      {/* TRIAL-USED-GOLIVE-GATE: the free-trial record paragraph and the "Free-trial record" retention bullet are true
          once migration 0028 is applied (trial_used table, keyed email hash, 24-month purge). Never call the hash
          anonymous (Holly 2026-11-17). */}
      <p className={P}>
        <strong>Free-trial record.</strong> When your free trial starts we store a one-way coded version of your email
        address (a keyed hash) and the start date. If you delete your account we keep that code and date for 24 months
        from the trial start, then delete them, to prevent repeat free trials (our legitimate interest in preventing
        abuse). Because we hold the key and could match it against an address, we treat it as personal information. You
        can object by emailing <a href="mailto:hello@actorslines.app">hello@actorslines.app</a>.
      </p>
      <p className={P}>
        <strong>Licence record.</strong> If you delete your account we also keep a record of the licence itself (such as type,
        dates, status and order reference). We keep it, with your name and email removed, for as long as we need it for
        our licence and payment accounts.
      </p>
      <p className={P}>
        You need an email address and password to have an account; everything else is optional unless needed for a
        feature you choose to use.
      </p>
      {/* OPENROUTER-GOLIVE-GATE: this paragraph and the OpenRouter rows describe request analysis through OpenRouter
          (hosts chosen from an approved list). True only after the OpenRouter triage build is live. Retention and training claims
          about OpenRouter or its hosts were removed 2026-12-13 (Holly F5/C4: ZDR and DPA unproved); do not reinstate them
          without Holly's proof (dashboard ZDR-only, DPA saved, served-provider record). */}
      <p className={P}>
        <strong>How we use AI and handle requests.</strong> We do <strong>not</strong> sell your information, use it for
        marketing, or make automated decisions with legal effects on you. To help us triage and plan improvements, the
        text of enhancement requests and problem reports (with email addresses and phone numbers removed first) is
        analysed by automated AI services and may be compared with other members&apos; requests. If you attach an audio
        voice note, we transcribe it privately on our own UK server, remove email addresses and phone numbers from the
        transcript, and send only the redacted transcript to an AI service for a triage summary. Screenshots, app
        details and the original audio file are <strong>never</strong> sent to any AI service, and attachments are
        visible only to the site owner and authorised admins. Please do not attach anything private (such as other
        people&apos;s personal details or scripts you do not have permission to share).
      </p>

      <h2 className="mt-6 font-semibold">What the Actors Lines app sends</h2>
      <p className={P}>
        Your scripts, recordings and notes stay on your phone and are not uploaded to us unless you choose to send a
        report or use the separate Learn Lines page on the website. The app connects to the internet only to:
      </p>
      <ul className={UL}>
        <li>
          <strong>Sign in and check access</strong> (via our account service and a bot-protection check on sign-in).
        </li>
        <li>
          <strong>Download voice/speech models and check for app updates</strong> from public releases hosted on GitHub
          (no account data is sent, though GitHub sees your IP address and request details).
        </li>
        <li>
          <strong>Download Google&apos;s English handwriting model</strong> (about 20 MB) from Google, only if you choose
          to write a note by hand and confirm the download. Your handwriting is then recognised on your phone.
        </li>
        <li>
          <strong>Download Google&apos;s on-device AI model, on phones that support it:</strong> this may start
          automatically (no account data or script text is sent by us).
        </li>
        <li>
          <strong>Download the classic plays list, and any classic play you add,</strong> from our website (only the
          download request is sent; like any web host, it sees your phone&apos;s IP address and request details).
        </li>
        <li>
          <strong>Speech recognition:</strong> the app uses your phone&apos;s speech service (such as Google&apos;s
          Android recogniser, which may process audio online) or an optional offline model you download. We ask the
          phone to work offline where possible, but cannot guarantee it. That audio is handled by your phone&apos;s
          speech provider under their terms; we do not receive it unless you attach a voice note to a report.
        </li>
        <li>
          <strong>Optional Script Analysis (Bring Your Own Key via OpenRouter):</strong> if you connect your own
          OpenRouter account, only your selected script context and prompt go directly from your phone to OpenRouter
          (never to our servers). We request Zero Data Retention endpoints on every call, though we cannot verify what
          each third-party model host does, and your own OpenRouter privacy settings (at{" "}
          <a href="https://openrouter.ai/settings/privacy" target="_blank" rel="noopener noreferrer">
            openrouter.ai/settings/privacy
          </a>
          ) also apply. Optional web research is off by default.
        </li>
        <li>
          <strong>Optional anonymous usage data (off by default):</strong> feature usage, app settings, app version,
          phone model, Android version and a random ID not linked to your account. You can reset or switch it off at any
          time.
        </li>
        <li>
          <strong>Reports you choose to send:</strong> sent only when you tap Send (recognition snippets or problem
          reports).
        </li>
      </ul>
      <p className={P}>
        <strong>On-device scanning &amp; ML Kit.</strong> The app uses Google&apos;s ML Kit for on-device document
        scanning, text recognition, handwriting recognition and the on-device AI. Your scans and text stay on your phone, but ML Kit sends Google standard diagnostic data
        (device details, app version, performance/error data and installation identifiers) under Google&apos;s ML Kit
        disclosure.
      </p>
      <p className={P}>
        <strong>Android backup.</strong> If Android&apos;s backup is on, Android copies some of the app&apos;s data,
        such as your settings, to your own Google account. We cannot see it. Your plays, scripts, notes and marks are
        not included, either in Google backup or in Android&apos;s phone-to-phone transfer, so use the app&apos;s own
        backup to keep them. Your sign-in details and access record, your anonymous usage ID and your OpenRouter API
        key are left out of both, so you sign in and reconnect OpenRouter again. Your voice recordings are left out of
        Google backup, but may be copied by phone-to-phone transfer.
      </p>

      <h2 id="beta" className="mt-6 font-semibold">The Actors Lines beta programme</h2>
      {/* BETA-RETENTION-GOLIVE-GATE: the 12-month and approved-without-account retention lines in "How long we keep it"
          are true only once the G1 retention migration is applied and the purge function deployed (WIP #269, Holly M1/M2). */}
      <p className={P}>
        If you apply to join the beta programme, we collect the details on the application form and the time you agreed
        to this notice so we can review your application and contact you. Places are limited and applying does not
        guarantee a place. Only the site owner and authorised admins can view applications. If an admin corrects your
        details, a record of the change is kept (the old and new value, when it was made and by which admin) with your
        application, and it is deleted when your application is deleted. If accepted, we add your Google account email
        to a private Google Group so Google Play recognises you as a tester and so we can send the group occasional
        emails about beta releases; you can leave the group at any time (Google handles that email under its own terms).
        If you withdraw or ask us to delete your application, we remove you from the Group. Our lawful basis is your
        consent, which you can withdraw at any time by emailing{" "}
        <a href="mailto:hello@actorslines.app">hello@actorslines.app</a>. Retention periods for beta applications are
        listed in &ldquo;How long we keep it&rdquo; below.
      </p>

      <h2 className="mt-6 font-semibold">Who else handles your information (processors and third parties)</h2>
      {/* Supabase London claim: project region eu-west-2 confirmed live by Slog 2026-12-13. */}
      {/* OPENROUTER-GOLIVE-GATE (processors row below): true only after the OpenRouter triage build is live.
          After PR 70 triage runs in the dispatch edge function and calls OpenRouter directly (no GitHub trigger). */}
      <LegalTable
        caption="Who else handles your information"
        head={["Who", "What they do", "Data", "Where"]}
        rows={[
          [
            <strong key="s">Supabase</strong>,
            "Database, sign-in, file and server-function hosting",
            "Account, access, website scripts, requests, reports (including attachments) and waiting-list data",
            "London, UK (some support/sub-processor access possible from elsewhere)",
          ],
          [
            <strong key="c">Cloudflare</strong>,
            "Website hosting, security/bot protection (Turnstile) and forwarding emails sent to hello@actorslines.app",
            "Visitor IP/browser data, Turnstile signals, forwarded email headers and content",
            "Global network, including the US",
          ],
          [
            <strong key="b">Brevo</strong>,
            "Sends transactional emails and relays our replies from hello@actorslines.app",
            "Email address, subject, message and delivery details",
            "EU (France/Belgium); group/sub-processors may include US and India under Brevo's DPA",
          ],
          [
            <>
              <strong>AI service providers</strong> (OpenRouter and approved model hosts; Anthropic)
            </>,
            "Automated analysis of request/report text (OpenRouter) and triage summaries of locally transcribed voice notes (Anthropic). Email addresses and phone numbers are removed first; screenshots, app details and audio files are never sent. Retention and handling are governed by each provider's terms",
            "Redacted request/report text or redacted voice-note transcript",
            "Outside the UK, including the US and Asia",
          ],
          [
            <>
              <strong>Google</strong> (independent controller: Gmail, Google Groups, Google Play &amp; phone services)
            </>,
            "Receives forwarded hello@ emails; holds the private beta tester Google Group (so Google Play recognises testers and the group can receive occasional emails about beta releases); provides phone speech, ML Kit, Android backup and app updates under Google's own terms",
            "Emails to/from hello@, beta tester Google email, and phone-level data (see app section)",
            "Worldwide, including the US",
          ],
          [
            <strong key="g">GitHub</strong>,
            "Hosts public model downloads and the app update/status file (independent controller)",
            "IP address and request details only",
            "Outside the UK, mainly the US",
          ],
        ]}
      />
      <p className={P}>
        <strong>International transfers.</strong> Where data is handled outside the UK, our core infrastructure
        providers rely on UK-approved safeguards (the UK Data Bridge or the UK International Data Transfer Addendum to EU
        standard contractual clauses). For AI providers (OpenRouter hosts and Anthropic), we send only redacted text with
        email addresses and phone numbers removed first, and we have not separately verified each host&apos;s transfer
        safeguard. Google and GitHub rely on their own safeguards under their terms.
      </p>

      <h2 className="mt-6 font-semibold">How long we keep it</h2>
      {/* PR60: the 12-month lines for usage data, recognition reports and support threads are true only once
          migration 0027 is applied, the lifecycle function is redeployed and one purge run has succeeded. */}
      {/* PR60-FOLLOW-UP: the "removed within 90 days" lines (trusted devices, invitations) need Holly's follow-up purge migration. */}
      <ul className={UL}>
        {/* INACTIVITY-LICENCE-EXEMPT-GOLIVE-GATE: this sentence is true only once the DEF190(b) exemption (index.ts, active non-trial licence, stamps cleared, clock from licence end) is deployed and Slog has checked it. Until then the previous wording stays. */}
        <li>
          <strong>Account, Learn Lines scripts, requests, comments and votes:</strong> kept until you delete your
          account (from your Profile page) or after 6 months with no sign-in, on the website or in the app, and no
          current paid/beta licence. Accounts with a current non-trial licence are not deleted for inactivity; once a
          licence ends, the 6 months run from the licence end date or last sign-in, whichever is later (we email
          warnings before deleting). Deleting your account deletes your requests, threads and votes (except the
          free-trial record and licence record described above); comments on other people&apos;s requests remain without
          your name.
        </li>
        {/* TRIAL-USED-GOLIVE-GATE: true once migration 0028 is applied. */}
        {/* TRIAL-CHECK-GOLIVE-GATE: true once migration 0030 is applied (fail-closed trial check writes the
            internal ID and time on a check fault; the note is removed with the account). */}
        <li>
          <strong>Free-trial record:</strong> coded email hash and start date kept for 24 months from trial start, even
          after account deletion, then deleted. (Any rare fault log from a failed trial check is deleted with your
          account.)
        </li>
        <li>
          <strong>Attachments on requests and reports:</strong> audio voice notes are deleted once reviewed and
          transcribed (or with closed requests); remaining attachments are deleted around 90 days after the
          request/report is closed, or when your account is deleted.
        </li>
        <li>
          <strong>Support message threads:</strong> deleted 12 months after a request is closed (kept while open).
        </li>
        <li>
          <strong>Anonymous usage data and recognition reports:</strong> deleted 12 months after collection (not linked
          to your account, so account deletion does not remove them earlier).
        </li>
        <li>
          <strong>Trusted-device records and invitations:</strong> expire after their short active period (30 days for
          trusted devices) and are removed within 90 days.
        </li>
        <li>
          <strong>Waiting list (iPhone notify):</strong> deleted if unconfirmed after 30 days, on unsubscribe, or no
          later than 12 months after signup.
        </li>
        <li>
          <strong>Beta applications:</strong> rejected applications deleted 6 months after decision; pending or
          withdrawn applications deleted 12 months after last status change; accepted applications kept until account
          deletion, or deleted 12 months after acceptance if the invitation is never used.
        </li>
        <li>
          <strong>Emails to us &amp; Brevo delivery logs:</strong> emails deleted within 12 months after we finish
          helping you (unactioned invite requests within 3 months; Google Play alerts once sent or after 12 months).
          Brevo retains delivery logs under our account settings; ask us if you want yours removed.
        </li>
        <li>
          <strong>Secure backups:</strong> we keep short-term secure backups of our database and stored files for up to{" "}
          <strong>37 days</strong> to protect against data loss or system failure. Deleted information remains in those
          backups until they expire automatically and is used only to recover from a fault. If we ever restore from a
          backup, we re-apply deletions requested since that backup was taken.
        </li>
      </ul>

      <h2 className="mt-6 font-semibold">Your rights</h2>
      <p className={P}>
        You can ask to see, correct, delete or restrict your information, move it to another service, or object where we
        rely on legitimate interests. Where we rely on consent, you can withdraw it at any time. Email{" "}
        <a href="mailto:hello@actorslines.app">hello@actorslines.app</a> &mdash; we reply within one month. You can
        delete your account yourself from your Profile page. If you are unhappy, tell us first; you can also complain
        to the Information Commissioner&apos;s Office (ico.org.uk, 0303 123 1113).
      </p>

      <h2 className="mt-6 font-semibold">Cookies and local storage</h2>
      <p className={P}>
        The website sets <strong>no advertising or analytics cookies</strong> and runs no analytics scripts, so we do not
        show a cookie banner (if we ever add analytics, we will ask first). We use browser storage only where strictly
        necessary to keep you signed in, remember a trusted device if you choose that option, run Cloudflare Turnstile
        bot protection, and support admin-only site management.
      </p>

      <h2 className="mt-6 font-semibold">Age</h2>
      <p className={P}>
        Actors Lines is for adults only (18 and over). We do not run age verification and do not knowingly collect
        information from anyone under 18. If you believe a child has given us information, email us and we will delete
        it.
      </p>

      <h2 className="mt-6 font-semibold">Videos</h2>
      <p className={P}>
        Tutorial videos, when shown, use a click-to-play preview so nothing is sent to YouTube until you press play.
        Pressing play loads the video from YouTube&apos;s privacy-enhanced domain (youtube-nocookie.com), which sends
        your IP address and device details to YouTube under Google&apos;s privacy policy. The same topics are also
        available as text help articles.
      </p>

      <h2 className="mt-6 font-semibold">Security and data safety</h2>
      <p className={P}>We take proportionate technical and organisational measures to protect your information, including:</p>
      <ul className={UL}>
        <li>
          <strong>Encryption and authentication:</strong> connections are encrypted in transit, stored data is protected
          at rest, passwords are stored hashed, and optional two-factor authentication is available on your Profile
          page.
        </li>
        <li>
          <strong>Access controls:</strong> administrative access to personal data, attachments and backups is
          restricted to the site owner and authorised administrators on a need-to-know basis.
        </li>
        <li>
          <strong>Security monitoring and maintenance:</strong> we use automated security checks, rate-limiting, routine
          service logging, software updates and diagnostic troubleshooting to detect abuse, fix faults and keep the
          service reliable.
        </li>
        <li>
          <strong>Backups and resilience testing:</strong> we keep short-term, access-restricted backups for up to 37
          days (stored securely under our control) and periodically test restoring them into isolated temporary
          environments &mdash; which are deleted immediately after testing &mdash; to verify our recovery process works.
        </li>
      </ul>
      <p className={P}>
        No system is perfectly secure. We will notify you and the ICO if a personal data breach puts your rights at
        risk.
      </p>

      <h2 className="mt-6 font-semibold">Changes</h2>
      <p className={P}>
        We will update this page and its date when things change, and email registered members about material changes.
      </p>
    </article>
  );
}
