import type {
  FrontPageContent,
  FrontPageSectionKey,
} from "../content/frontPageDefaults";
import {
  FRONT_PAGE_ASSET_PREFIX,
  FRONT_PAGE_BUCKET,
  extractFrontPageAssetPaths,
  mergeFrontPageRows,
} from "./frontPageHelpers";
import {
  validateImageUploadFile,
  validatePortraitAspect,
  validateSectionContent,
} from "./frontPageValidation";
import { supabase, supabaseConfigured } from "./supabase";

export {
  FRONT_PAGE_ASSET_PREFIX,
  FRONT_PAGE_BUCKET,
  extractFrontPageAssetPaths,
  mergeFrontPageRows,
};

export type FrontPageImageSlot = "hero" | "editShot" | "practiceShot";

export interface UploadedFrontPageAsset {
  url: string;
  width: number;
  height: number;
}

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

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
  if (!supabaseConfigured) return mergeFrontPageRows(null);

  try {
    const { data, error } = await supabase
      .from("front_page_sections")
      .select("section_key, content");

    return mergeFrontPageRows(
      data as Array<{ section_key: string; content: unknown }> | null,
      error,
    );
  } catch {
    // Public landing page always falls back to defaults on transient errors.
    return mergeFrontPageRows(null);
  }
}

export async function uploadFrontPageAsset(
  slot: FrontPageImageSlot,
  file: File,
): Promise<UploadedFrontPageAsset> {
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
  return { url: data.publicUrl, width, height };
}

export async function deleteFrontPageAssets(urls: string[]): Promise<void> {
  const paths = extractFrontPageAssetPaths(urls);
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(FRONT_PAGE_BUCKET).remove(paths);
  } catch {
    // Best-effort asset cleanup.
  }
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

  await deleteFrontPageAssets(oldUrls);
}
