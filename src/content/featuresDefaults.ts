export interface FeatureItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  bullets: string[];
  note: string | null;
  showOnFrontPage: boolean;
  sortOrder: number;
}

export const featuresDefaults: FeatureItem[] = [
  {
    id: "feature-importing-scripts",
    slug: "importing-scripts",
    title: "Importing scripts",
    description:
      "Scan a paper script or import a PDF. Prefer just speaking it? No problem, one run and the whole script is transcribed from your words.",
    bullets: [
      "Handles one page per scan or two pages per sheet (an A5 booklet opened flat).",
      "Fix any line the scanner misread, and teach the app your script's layout.",
      "On some phones an optional AI check helps with uncertain lines (experimental).",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 0,
  },
  {
    id: "feature-hide-and-reveal",
    slug: "hide-and-reveal",
    title: "Sophisticated hide and reveal",
    description:
      "Filter by My Lines, Cue-to-Cue and define Sections. Every line has an individual hide status so you can hide only what you've learned.",
    bullets: [
      "You set how much is hidden, and it can differ from line to line.",
      "A running count shows how many of your lines are hidden.",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 1,
  },
  {
    id: "feature-hear-other-characters",
    slug: "hear-other-characters",
    title: "Three ways to hear other characters",
    description:
      "On-device, downloadable natural voices, or self-tape recordings of your own; cached after generation to save your battery.",
    bullets: [
      "Ten natural voices (four British) are a one-off download. Until you download them, the app uses your phone's own voice.",
      "Blend voices to make your own, or record the other parts yourself (see [Selftape](#selftape)).",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 2,
  },
  {
    id: "feature-scoring",
    slug: "scoring",
    title: "Helping you improve - scoring",
    description:
      "Every line and session gets a score. A heat-map for lines that need more work. a Line Review filter helps you focus on what needs polishing.",
    bullets: [
      "Score a whole speech in one continuous take with a live accuracy readout.",
      "Speech may be processed by your phone's speech service, which on some phones is Google's (see our [privacy policy](/privacy)).",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 3,
  },
  {
    id: "feature-built-for-theatre",
    slug: "built-for-theatre",
    title: "Built for theatre - script and more",
    description:
      "Add Entrances and Exits, lighting cues, stage directions, Notes and memory aids on any line.",
    bullets: [
      "Mark entrances and exits with arrows and jump straight to your next line, entrance or exit.",
      "Keep printed pages aligned with page breaks and silent lighting cues.",
      "Attach notes or memory aids against any line, just as you would in pencil.",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 4,
  },
  {
    id: "feature-script-analysis",
    slug: "script-analysis",
    title: "Develop your character - script analysis",
    description:
      "Connect your own AI subscription and query the script from within the app to help you find depth and nuance for your performance.",
    bullets: [
      "Bring your own OpenRouter account so queries run against your own credits and chosen models.",
      "Every request is sent only over Zero Data Retention (ZDR) endpoints.",
      "Save and edit study reports in your library and jump from any citation straight to that line in Practice.",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 5,
  },
  {
    id: "feature-sound-effects",
    slug: "sound-effects",
    title: "Sound effects - when audio matters",
    description:
      "Upload and place audio files where you need them for your practice; with tools to choose start, end and volume",
    bullets: [
      "Attach short audio clips to any point in a scene so sound cues play automatically between lines.",
      "Trim start time and play length to the tenth of a second, with a smooth fade-out at the end.",
      "Audition cues in place and adjust cue volume up to 200% without leaving the editor.",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 6,
  },
  {
    id: "feature-classics",
    slug: "classics",
    title: "100 Classics ready to go",
    description:
      "Whether you are testing the app or genuinely performing a classic; no scans necessary for 100+ classics you instantly download and use",
    bullets: [
      "Download classic plays straight into the app with scenes, characters and lines already structured (see the [Classics library](/classics)).",
      "Pick your character and start practising immediately without scanning or importing a script.",
      "Ideal for trying out reveal modes, voices and scoring before bringing in your own script.",
    ],
    note: null,
    showOnFrontPage: true,
    sortOrder: 7,
  },
  {
    id: "feature-selftape",
    slug: "selftape",
    title: "Selftape",
    description:
      "Prefer a real voice to a synthetic one? Record your scene partners (or friends) reading their lines and run the scene with those recordings.",
    bullets: [
      "Record scene partners' cue lines on your phone and play those real recordings during Practice runs.",
      "Enable Selftape per play, with automatic fallback to synthesised voices for any unrecorded line.",
      "Filter recording sessions to missing lines only, cue-to-cue lines, or specific sections.",
    ],
    note: null,
    showOnFrontPage: false,
    sortOrder: 8,
  },
  {
    id: "feature-your-plays-are-yours",
    slug: "your-plays-are-yours",
    title: "Your plays are yours",
    description:
      "In the app, your scripts are stored on your phone. They are not uploaded to us unless you choose to send us pages that will not import. Back up a play and share it with other cast members, or export it. Android backup, if you have it on, copies your plays to your own Google account.",
    bullets: [
      "Scripts added in the app stay on your phone unless you choose to send us problem pages. We use those only to fix the problem, then delete them.",
      "Export a personal backup or a character-neutral cast copy to share with fellow actors.",
      "Create a full zip archive including cover images, sound cues and recordings, and restore by merging or replacing.",
    ],
    note: null,
    showOnFrontPage: false,
    sortOrder: 9,
  },
  {
    id: "feature-learn-lines-website",
    slug: "learn-lines-website",
    title: "Learn Lines on the website",
    description:
      "Members can also upload a script to the Learn Lines page on this site and practise in the browser. Scripts uploaded there are stored on our server, and can be shared with other members.",
    bullets: [
      "Upload an exported play to practise your lines directly in a desktop or mobile browser.",
      "Scripts uploaded to Learn Lines are stored on our server so you can access them online.",
      "Share uploaded plays with other invited members for group line learning.",
    ],
    note: "Accounts are by invitation at present.",
    showOnFrontPage: false,
    sortOrder: 10,
  },
];

export function cloneFeaturesDefaults(): FeatureItem[] {
  return featuresDefaults.map((feature) => ({
    ...feature,
    bullets: [...feature.bullets],
  }));
}
