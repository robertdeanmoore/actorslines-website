export type FrontPageSectionKey =
  | "hero"
  | "bento"
  | "screenshots"
  | "trust"
  | "kb_promo";

export interface HeroContent {
  titleMain: string;
  titleAccent: string;
  lead: string;
  imageUrl: string;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
}

export interface BentoItemContent {
  title: string;
  body: string;
}

export interface BentoContent {
  title: string;
  items: BentoItemContent[];
}

export interface ScreenshotSlotContent {
  imageUrl: string;
  imageAlt: string;
  captionTitle: string;
  captionBody: string;
  imageWidth?: number;
  imageHeight?: number;
}

export interface ScreenshotsContent {
  eyebrow: string;
  title: string;
  editShot: ScreenshotSlotContent;
  practiceShot: ScreenshotSlotContent;
}

export interface TrustContent {
  title: string;
  lines: [string, string, string];
}

export interface KbPromoContent {
  title: string;
  body: string;
}

export interface FrontPageContent {
  hero: HeroContent;
  bento: BentoContent;
  screenshots: ScreenshotsContent;
  trust: TrustContent;
  kb_promo: KbPromoContent;
}

export const frontPageDefaults: FrontPageContent = {
  hero: {
    titleMain: "Learn your lines.",
    titleAccent: "Your way.",
    lead: "Actors Lines is the line-learning app for actors, from a scanned script to a word-perfect performance, with every other part read aloud for you.",
    imageUrl: "/app-screenshots/al-scenes-864.webp",
    imageAlt:
      "Phone screen of the Actors Lines scenes list in the Light Paper theme: a search bar, then five scene cards with recording status, counts and a speaker bar.",
  },
  bento: {
    title: "What Actors Lines does",
    items: [
      {
        title: "Scan or import your script",
        body: "Scan a paper script with your camera or import a PDF. Actors Lines builds your scenes, characters and lines from it.",
      },
      {
        title: "Hide and reveal your lines",
        body: "Choose how much you see: reveal modes, My Lines Only, cue-to-cue and sections, so you practise the way you learn.",
      },
      {
        title: "Hear the other parts",
        body: "Natural voices, or recordings of your own, read every other character while you play yours.",
      },
      {
        title: "See how each line went",
        body: "Say a line and get an accuracy score. A heat-map shows which lines and scenes need more work.",
      },
      {
        title: "Built for theatre",
        body: "Entrances and exits, sound and lighting cues, collapsible sections, and a jump to the next entrance.",
      },
      {
        title: "Self-tape cues",
        body: "Record cue lines in your own voice for self-tapes and practice runs.",
      },
    ],
  },
  screenshots: {
    eyebrow: "The app",
    title: "See it in action",
    editShot: {
      imageUrl: "/app-screenshots/al-edit-864.webp",
      imageAlt:
        "Phone screen of the Actors Lines Edit view in the Light Paper theme: Act 1, Scene 2 as plain text, each line with a clock icon, and a toolbar for cues.",
      captionTitle: "Edit: build your script.",
      captionBody:
        "Check your script text, add sound, light and stage cues, and skip or page-mark lines.",
    },
    practiceShot: {
      imageUrl: "/app-screenshots/al-practice-864.webp",
      imageAlt:
        "Phone screen of the Actors Lines Practice view in the Light Paper theme: the scene with words blanked out as underlines, mode tabs and a Run this scene button.",
      captionTitle: "Practice: hide lines, recall them.",
      captionBody:
        "Hide words or whole lines, then say them from memory. You choose how much is hidden, and it can differ from line to line. The app shows the count.",
    },
  },
  trust: {
    title: "Why actors trust it",
    lines: [
      "In the app, your scripts stay on your phone unless you choose to send us pages that will not import. Android backup and speech recognition can involve Google.",
      "This website sets no advertising or analytics cookies.",
      "Made by You Never Know Productions.",
    ],
  },
  kb_promo: {
    title: "Help shape Actors Lines",
    body: "Read our line-learning knowledge base, no account needed. Members, who join by invitation at present, also get a direct line to development: suggest enhancements, vote on other actors' ideas and see which ones we take forward.",
  },
};

export function cloneFrontPageDefaults(): FrontPageContent {
  return {
    hero: { ...frontPageDefaults.hero },
    bento: {
      title: frontPageDefaults.bento.title,
      items: frontPageDefaults.bento.items.map((item) => ({ ...item })),
    },
    screenshots: {
      eyebrow: frontPageDefaults.screenshots.eyebrow,
      title: frontPageDefaults.screenshots.title,
      editShot: { ...frontPageDefaults.screenshots.editShot },
      practiceShot: { ...frontPageDefaults.screenshots.practiceShot },
    },
    trust: {
      title: frontPageDefaults.trust.title,
      lines: [...frontPageDefaults.trust.lines] as [string, string, string],
    },
    kb_promo: { ...frontPageDefaults.kb_promo },
  };
}
