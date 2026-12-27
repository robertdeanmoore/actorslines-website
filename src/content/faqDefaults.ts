export interface FaqItem {
  id: string;
  categoryId: string;
  question: string;
  answer: string;
  sortOrder: number;
}

export interface FaqCategory {
  id: string;
  title: string;
  sortOrder: number;
  items: FaqItem[];
}

export const faqDefaults: FaqCategory[] = [
  {
    id: "faq-getting-it",
    title: "Getting it",
    sortOrder: 0,
    items: [
      {
        id: "faq-what-is-actors-lines",
        categoryId: "faq-getting-it",
        question: "What is Actors Lines?",
        answer:
          "A line-learning app for actors. You scan or import your script, then hide and reveal your lines, hear the other parts read aloud and see how each line went. It is made by You Never Know Productions.",
        sortOrder: 0,
      },
      {
        id: "faq-which-phones",
        categoryId: "faq-getting-it",
        question: "Which phones does it run on?",
        answer:
          "Android. There is no iPhone version, and nothing is promised. If you want a one-off email if that changes, use the iPhone notify form on the [home page](/).",
        sortOrder: 1,
      },
      {
        id: "faq-how-do-i-get-the-app",
        categoryId: "faq-getting-it",
        question: "How do I get the app?",
        answer:
          "Actors Lines is not on Google Play yet. You can [apply to join the Android beta programme](/beta). I review applications and invite accepted applicants. Places are limited and applying does not guarantee one. The Android beta is open to people in the UK only for now (Google Play tester access is limited to the UK).",
        sortOrder: 2,
      },
      {
        id: "faq-how-do-i-get-an-account",
        categoryId: "faq-getting-it",
        question: "How do I get an account?",
        answer:
          "Accounts are by invitation for now, and sign-up is closed. If you would like an invitation, email [hello@actorslines.app](mailto:hello@actorslines.app).",
        sortOrder: 3,
      },
      {
        id: "faq-forgot-password",
        categoryId: "faq-getting-it",
        question: "I forgot my password.",
        answer: 'Use "Forgot password" on the sign-in page. We email you a reset link.',
        sortOrder: 4,
      },
    ],
  },
  {
    id: "faq-using-it",
    title: "Using it",
    sortOrder: 1,
    items: [
      {
        id: "faq-how-do-i-get-my-script-in",
        categoryId: "faq-using-it",
        question: "How do I get my script in?",
        answer:
          "Open the app, tap Import, then scan the pages with your camera or choose a PDF. A PDF usually works best, especially for a whole play. Check the result and fix any line the scanner misread before you save.",
        sortOrder: 0,
      },
      {
        id: "faq-any-script",
        categoryId: "faq-using-it",
        question: "Does it work with any script?",
        answer:
          "It reads most plain scripts and booklets, but print and scan quality vary, so always check the import. You can also teach it your script's layout.",
        sortOrder: 1,
      },
      {
        id: "faq-who-reads-other-characters",
        categoryId: "faq-using-it",
        question: "Who reads the other characters?",
        answer:
          "The app does, in natural voices, one per character. Download the voice pack once; until then it uses your phone's own voice. Or record the parts yourself in Selftape.",
        sortOrder: 2,
      },
      {
        id: "faq-does-it-listen-to-me",
        categoryId: "faq-using-it",
        question: "Does it listen to me?",
        answer:
          "Yes. Say a line and it scores your accuracy, and a heat-map shows where you need more work. Your phone's speech service does the listening and, depending on your phone, that may be Google's. We do not receive your speech.",
        sortOrder: 3,
      },
      {
        id: "faq-does-it-need-the-internet",
        categoryId: "faq-using-it",
        question: "Does it need the internet?",
        answer:
          "Some things do: signing in, downloading voices and speech models, checking for updates, and your phone's speech service on some phones. I have not tested and do not promise a fully offline mode.",
        sortOrder: 4,
      },
      {
        id: "faq-can-i-use-the-website-instead",
        categoryId: "faq-using-it",
        question: "Can I use the website instead?",
        answer:
          "Members can upload a script to Learn Lines on this site and practise in the browser. It is a lighter version of the app's Practice screen.",
        sortOrder: 5,
      },
      {
        id: "faq-suggest-a-feature",
        categoryId: "faq-using-it",
        question: "How do I suggest a feature?",
        answer:
          'Signed-in members can use the "Suggest an enhancement" form or vote on the enhancement board. See Support.',
        sortOrder: 6,
      },
      {
        id: "faq-script-will-not-import",
        categoryId: "faq-using-it",
        question: "My script will not import properly. Can you look at it?",
        answer:
          'Yes. In newer versions of the app, sign in and tap "Report this import" straight after the import. Pick the problem pages, 10 at most, and tell us what went wrong. A person looks at them. We do not give your pages to any online AI service or AI assistant, and we use them only to fix the problem you reported.\n\nWe delete the pages from our server 90 days after we close your report, and never later than 180 days after we receive it. System snapshots may hold a copy for up to 7 days more. You can withdraw a report at any time. Our [privacy policy](/privacy) has the details.\n\nWe cannot fix every script. Handwritten scripts, screenplays, scripts with two speakers side by side and scripts in non-Latin alphabets are not supported.',
        sortOrder: 7,
      },
    ],
  },
  {
    id: "faq-your-data",
    title: "Your data",
    sortOrder: 2,
    items: [
      {
        id: "faq-where-are-my-scripts-kept",
        categoryId: "faq-your-data",
        question: "Where are my scripts kept?",
        answer:
          "In the app, on your phone. They are not uploaded to us, unless you choose to send us pages of a script that will not import properly. On the website, scripts you put into Learn Lines are stored on our server so you can use them there, and you can share them with other members. Our [privacy policy](/privacy) has the details.",
        sortOrder: 0,
      },
      {
        id: "faq-does-google-see-my-scripts",
        categoryId: "faq-your-data",
        question: "Does Google see my scripts?",
        answer:
          "We do not upload your scripts to Google. When you say a line, your phone's speech service may process your speech (see above). The scanner library the app uses (Google ML Kit) sends Google some device information, such as app version and error data, and Android backup, if you turn it on, saves your plays to your own Google account.",
        sortOrder: 1,
      },
      {
        id: "faq-back-up-or-move-plays",
        categoryId: "faq-your-data",
        question: "Can I back up or move my plays?",
        answer:
          "Yes. Back up or export a play from the app and restore or share it on another phone.",
        sortOrder: 2,
      },
      {
        id: "faq-do-you-track-me",
        categoryId: "faq-your-data",
        question: "Do you track me?",
        answer:
          "This website sets no advertising or analytics cookies. In the app, anonymous usage data is off unless you turn it on in Settings.",
        sortOrder: 3,
      },
      {
        id: "faq-what-happens-to-suggestions",
        categoryId: "faq-your-data",
        question: "What happens to my suggestions?",
        answer:
          "Suggestions are processed by an AI service (provided through OpenRouter) to help us analyse them, and may be compared with other members' suggestions. They do not oblige us to build anything. See the [privacy policy](/privacy).",
        sortOrder: 4,
      },
      {
        id: "faq-delete-account",
        categoryId: "faq-your-data",
        question: "Can I delete my account?",
        answer:
          "Yes. Use Delete account on your Profile page. It removes your details, scripts, votes and requests, including any request on the public board and any script pages you sent us in a report. Comments you wrote on other people's requests stay without your name. To stop the free trial being repeated, we keep a coded version of your email address (not the address itself) and your trial start date for 24 months, then delete them. Accounts unused for 6 months are deleted the same way, after we email you a warning.",
        sortOrder: 5,
      },
      {
        id: "faq-for-children",
        categoryId: "faq-your-data",
        question: "Is it for children?",
        answer: "No. Actors Lines is for adults, aged 18 and over.",
        sortOrder: 6,
      },
    ],
  },
  {
    id: "faq-help",
    title: "Help",
    sortOrder: 3,
    items: [
      {
        id: "faq-who-do-i-contact",
        categoryId: "faq-help",
        question: "Who do I contact?",
        answer:
          "Email [hello@actorslines.app](mailto:hello@actorslines.app). We aim to reply within 3 working days.",
        sortOrder: 0,
      },
      {
        id: "faq-who-makes-actors-lines",
        categoryId: "faq-help",
        question: "Who makes Actors Lines?",
        answer: "Robert Dean Moore, trading as You Never Know Productions, Hadleigh, Essex.",
        sortOrder: 1,
      },
      {
        id: "faq-script-rights-holder",
        categoryId: "faq-help",
        question: "I own the rights to a script. How do I ask you to delete pages from it?",
        answer:
          "Email [hello@actorslines.app](mailto:hello@actorslines.app) with the title and how the rights are yours. You do not need an account. We will look for pages from that script in the reports people have sent us, delete any we find and tell you when we have done so. We cannot see or delete scripts on people's own phones.",
        sortOrder: 2,
      },
    ],
  },
];

export function cloneFaqDefaults(): FaqCategory[] {
  return faqDefaults.map((category) => ({
    ...category,
    items: category.items.map((item) => ({ ...item })),
  }));
}
