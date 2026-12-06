import {
  cloneFrontPageDefaults,
  type FrontPageContent,
  type FrontPageSectionKey,
} from "../content/frontPageDefaults.ts";
import {
  getSupabaseOrigin,
  validateSectionContent,
} from "./frontPageValidation.ts";

export const FRONT_PAGE_BUCKET = "front-page-assets";
export const FRONT_PAGE_ASSET_PREFIX = `${getSupabaseOrigin()}/storage/v1/object/public/${FRONT_PAGE_BUCKET}/`;

export function extractFrontPageAssetPaths(
  urls: string[],
  prefix: string = FRONT_PAGE_ASSET_PREFIX,
): string[] {
  const paths: string[] = [];
  for (const url of urls) {
    if (typeof url === "string" && url.startsWith(prefix)) {
      const path = url.slice(prefix.length);
      if (path && !path.includes("..") && !path.includes("?") && !path.includes("#")) {
        paths.push(path);
      }
    }
  }
  return paths;
}

export function mergeFrontPageRows(
  rows: Array<{ section_key: string; content: unknown }> | null | undefined,
  error?: unknown,
): FrontPageContent {
  const merged = cloneFrontPageDefaults();
  if (error || !rows) return merged;

  for (const row of rows) {
    const key = row.section_key as FrontPageSectionKey;
    if (!(key in merged)) continue;
    const validated = validateSectionContent(key, row.content);
    if (validated.valid) {
      (merged as unknown as Record<FrontPageSectionKey, unknown>)[key] = validated.data;
    }
  }
  return merged;
}
