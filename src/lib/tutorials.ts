import { supabase } from "./supabase";
import type { Profile } from "./types";
import {
  isAdminAal2Session,
  resolveTutorialsAdminAccess,
  parseYouTubeVideoId,
  validateTutorialFields,
  type TutorialFieldErrors,
  type TutorialFieldName,
  type TutorialFormInput,
  type TutorialSlot,
  type TutorialsAdminAccess,
  type ValidatedTutorialPayload,
} from "./tutorialsValidation";

export {
  isAdminAal2Session,
  resolveTutorialsAdminAccess,
  parseYouTubeVideoId,
  validateTutorialFields,
  type TutorialFieldErrors,
  type TutorialFieldName,
  type TutorialFormInput,
  type TutorialSlot,
  type TutorialsAdminAccess,
  type ValidatedTutorialPayload,
};

const SLOT_COLUMNS =
  "slot_number, video_id, title, description, duration, vertical, is_active, updated_at, updated_by";

export async function checkIsAdminAal2(
  profile: Profile | null,
  needsMfa: boolean,
): Promise<boolean> {
  if (!profile || profile.role !== "admin" || needsMfa) return false;
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return false;
  return isAdminAal2Session({
    profile,
    needsMfa,
    currentLevel: data?.currentLevel,
  });
}

export async function resolveAdminAccess(
  profile: Profile | null,
  needsMfa: boolean,
): Promise<TutorialsAdminAccess> {
  if (!profile || profile.role !== "admin" || needsMfa) return "public";
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return "public";
  return resolveTutorialsAdminAccess({
    profile,
    needsMfa,
    currentLevel: data?.currentLevel,
    nextLevel: data?.nextLevel,
  });
}

export async function fetchPublicTutorials(): Promise<TutorialSlot[]> {
  const { data, error } = await supabase
    .from("tutorial_slots")
    .select(SLOT_COLUMNS)
    .eq("is_active", true)
    .not("video_id", "is", null)
    .order("slot_number", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as TutorialSlot[];
}

export async function fetchAllTutorialSlots(): Promise<TutorialSlot[]> {
  const { data, error } = await supabase
    .from("tutorial_slots")
    .select(SLOT_COLUMNS)
    .order("slot_number", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as TutorialSlot[];
}

export async function saveTutorialSlot(params: {
  slotNumber: number;
  payload: ValidatedTutorialPayload;
  isActive: boolean;
  userId: string;
}): Promise<TutorialSlot> {
  const { data, error } = await supabase
    .from("tutorial_slots")
    .update({
      video_id: params.payload.video_id,
      title: params.payload.title,
      description: params.payload.description,
      duration: params.payload.duration,
      vertical: true,
      is_active: params.isActive,
      updated_at: new Date().toISOString(),
      updated_by: params.userId,
    })
    .eq("slot_number", params.slotNumber)
    .select(SLOT_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as TutorialSlot;
}

export async function toggleTutorialSlotActive(params: {
  slotNumber: number;
  isActive: boolean;
  userId: string;
}): Promise<TutorialSlot> {
  const { data, error } = await supabase
    .from("tutorial_slots")
    .update({
      is_active: params.isActive,
      updated_at: new Date().toISOString(),
      updated_by: params.userId,
    })
    .eq("slot_number", params.slotNumber)
    .select(SLOT_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as TutorialSlot;
}

export async function clearTutorialSlot(params: {
  slotNumber: number;
  userId: string;
}): Promise<TutorialSlot> {
  const { data, error } = await supabase
    .from("tutorial_slots")
    .update({
      video_id: null,
      title: "",
      description: "",
      duration: "",
      vertical: true,
      is_active: false,
      updated_at: new Date().toISOString(),
      updated_by: params.userId,
    })
    .eq("slot_number", params.slotNumber)
    .select(SLOT_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as TutorialSlot;
}

export async function swapTutorialSlots(slotA: number, slotB: number): Promise<void> {
  const { error } = await supabase.rpc("swap_tutorial_slots", {
    slot_a: slotA,
    slot_b: slotB,
  });
  if (error) throw new Error(error.message);
}
