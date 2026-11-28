import type { VideoPoster } from "../components/tutorials/LiteYouTube";

export type Tutorial = {
  /** Unique slug, used as the React key. */
  id: string;
  /** 11-character YouTube video id. */
  videoId: string;
  title: string;
  /** Display text such as "1:10" (minutes:seconds), supplied by Robert with the video. */
  duration: string;
  /** One or two plain sentences. */
  description: string;
  /** Optional heading to group under, e.g. "Getting started". */
  category?: string;
  /** True for a vertical (YouTube Shorts) video: the card is portrait instead of 16:9. */
  vertical?: boolean;
  /** Self-hosted poster in public/video-posters/ (1280x720 webp). */
  poster?: VideoPoster;
};
