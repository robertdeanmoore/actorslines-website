import type { ComponentPropsWithRef } from "react";
import DeviceFrame from "./DeviceFrame";
import { frontPageDefaults, type ScreenshotSlotContent } from "../../content/frontPageDefaults";

const SIZES = "(min-width: 48rem) 20rem, min(18.75rem, 78vw)";
const DIR = "/app-screenshots";

// Natural size of the 864w files (cropped to 864x1829); the 540w file is the same ratio (LL0064).
export const editShot = {
  src: `${DIR}/al-edit-864.webp`,
  srcSet: `${DIR}/al-edit-540.webp 540w, ${DIR}/al-edit-864.webp 864w`,
  sizes: SIZES,
  width: 864,
  height: 1829,
  alt: "Phone screen of the Actors Lines Edit view in the Light Paper theme: the script of Act 1, Scene 2 as plain text, each line with a clock icon and drag handle, a search bar, and a bottom toolbar of Sound, Light, Stage, Skip, Page and Line.",
};

export const practiceShot = {
  src: `${DIR}/al-practice-864.webp`,
  srcSet: `${DIR}/al-practice-540.webp 540w, ${DIR}/al-practice-864.webp 864w`,
  sizes: SIZES,
  width: 864,
  height: 1829,
  alt: "Phone screen of the Actors Lines Practice view in the Light Paper theme: the same scene with some words blanked out as underlines, mode tabs Notes, All, Blank, Word and Random, a counter reading Total 14, Hidden 4, Ratio 28%, and a Run this scene button.",
};

// Hero image under the hero call-to-action button. Play title redacted (blocked out) in the pixels.
export const scenesShot = {
  src: `${DIR}/al-scenes-864.webp`,
  srcSet: `${DIR}/al-scenes-540.webp 540w, ${DIR}/al-scenes-864.webp 864w`,
  sizes: SIZES,
  width: 864,
  height: 1829,
  alt: "Phone screen of the Actors Lines scenes list in the Light Paper theme: a search bar, then five scene cards, each showing its recording status for All and C2C, its section, line and hidden counts, its hidden-line ratio, and a coloured bar of who speaks.",
};

function getScreenshotProps(slot: ScreenshotSlotContent): ComponentPropsWithRef<typeof DeviceFrame>["shot"] {
  const isAppScreenshot = slot.imageUrl === "/app-screenshots/al-edit-864.webp" || slot.imageUrl === "/app-screenshots/al-practice-864.webp";
  if (isAppScreenshot) {
    const srcSetDir = slot.imageUrl.replace("-864.webp", "");
    return {
      src: slot.imageUrl,
      srcSet: `${srcSetDir}-540.webp 540w, ${srcSetDir}-864.webp 864w`,
      sizes: SIZES,
      width: 864,
      height: 1829,
      alt: slot.imageAlt,
    };
  }
  return {
    src: slot.imageUrl,
    width: slot.imageWidth ?? 864,
    height: slot.imageHeight ?? 1829,
    alt: slot.imageAlt,
  };
}

function renderCaption(slot: ScreenshotSlotContent) {
  return (
    <>
      <span className="al-device__caption-title">{slot.captionTitle}</span>
      {slot.captionBody}
    </>
  );
}

// Hero image under the hero call-to-action button. Play title redacted (blocked out) in the pixels.
export default function ScreenshotPair({
  editShot = frontPageDefaults.screenshots.editShot,
  practiceShot = frontPageDefaults.screenshots.practiceShot,
}: {
  editShot?: ScreenshotSlotContent;
  practiceShot?: ScreenshotSlotContent;
}) {
  return (
    <div className="al-shots">
      <DeviceFrame
        shot={getScreenshotProps(editShot)}
        caption={renderCaption(editShot)}
      />
      <DeviceFrame
        shot={getScreenshotProps(practiceShot)}
        caption={renderCaption(practiceShot)}
      />
    </div>
  );
}
