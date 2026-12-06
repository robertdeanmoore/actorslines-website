import {
  frontPageDefaults,
  type FrontPageContent,
  type FrontPageSectionKey,
} from "../content/frontPageDefaults";
import {
  validateImageUploadFile,
  validatePortraitAspect,
  validateSectionContent,
} from "./frontPageValidation";
import { supabase, supabaseConfigured } from "./supabase";

export const FRONT_PAGE_BUCKET = "front-page-assets";
export const FRONT_PAGE_ASSET_PREFIX =
  "https://dicywovaxxuwnkidinpn.supabase.co/storage/v1/object/public/front-page-assets/";

export type FrontPageImageSlot = "hero" | "editShot" | "practiceShot";

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

function cloneDefaults(): FrontPageContent {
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
    cta_band: { ...frontPageDefaults.cta_band },
  };
}

export function extractFrontPageAssetPaths(urls: string[]): string[] {
  const paths: string[] = [];
  for (const url of urls) {
    if (typeof url === "string" && url.startsWith(FRONT_PAGE_ASSET_PREFIX)) {
      const path = url.slice(FRONT_PAGE_ASSET_PREFIX.length);
      if (path && !path.includes("..")) {
        paths.push(path);
      }
    }
  }
  return paths;
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }
  return await new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("The image could not be decoded."));
    };
    img.src = objectUrl;
  });
}

export async function fetchFrontPageContent(): Promise<FrontPageContent> {
  const merged = cloneDefaults();
  if (!supabaseConfigured) return merged;

  try {
    const { data, error } = await supabase
      .from("front_page_sections")
      .select("section_key, content");

    if (error || !data) return merged;

    for (const row of data as Array<{ section_key: string; content: unknown }>) {
      const key = row.section_key as FrontPageSectionKey;
      if (!(key in merged)) continue;
      const validated = validateSectionContent(key, row.content);
      if (validated.valid) {
        (merged as Record<FrontPageSectionKey, unknown>)[key] = validated.data;
      }
    }
  } catch {
    // Public landing page always falls back to defaults on transient errors.
  }

  return merged;
}

export async function uploadFrontPageAsset(slot: FrontPageImageSlot, file: File): Promise<string> {
  const headerBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const fileError = validateImageUploadFile(file, headerBytes);
  if (fileError) {
    throw new Error(fileError);
  }

  const { width, height } = await readImageDimensions(file);
  const aspectError = validatePortraitAspect(width, height);
  if (aspectError) {
    throw new Error(aspectError);
  }

  const ext = EXTENSION_BY_MIME[file.type] ?? "webp";
  const path = `${slot}-${Date.now()}.${ext}`;

  const { error } = await supabase.storage
    .from(FRONT_PAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "31536000",
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    throw new Error(error.message);
  }

  const { data } = supabase.storage.from(FRONT_PAGE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function saveFrontPageSection<K extends FrontPageSectionKey>(
  key: K,
  content: FrontPageContent[K],
  userId: string,
): Promise<FrontPageContent[K]> {
  const validated = validateSectionContent(key, content);
  if (!validated.valid) {
    throw new Error(validated.error);
  }

  const { error } = await supabase
    .from("front_page_sections")
    .upsert(
      {
        section_key: key,
        content: validated.data,
        updated_at: new Date().toISOString(),
        updated_by: userId,
      },
      { onConflict: "section_key" },
    );

  if (error) {
    throw new Error(error.message);
  }

  return validated.data as FrontPageContent[K];
}

export async function resetFrontPageSection(
  key: FrontPageSectionKey,
  oldUrls: string[] = [],
): Promise<void> {
  const { error } = await supabase
    .from("front_page_sections")
    .delete()
    .eq("section_key", key);

  if (error) {
    throw new Error(error.message);
  }

  const paths = extractFrontPageAssetPaths(oldUrls);
  if (paths.length > 0) {
    try {
      await supabase.storage.from(FRONT_PAGE_BUCKET).remove(paths);
    } catch {
      // Best-effort asset cleanup after DB row reset.
    }
  }
}
