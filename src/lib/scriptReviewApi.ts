// Calls to the script-report edge functions (WIP #255 P8.3).
import { supabase } from "./supabase";

export async function invokeScript<T = Record<string, unknown>>(
  fn: "script-admin" | "submit-request-app", body: Record<string, unknown>,
): Promise<{ data: T | null; error: string | null }> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (!error) return { data: data as T, error: null };
  let message = "That did not work, and nothing has changed. Try again.";
  try {
    const context = (error as { context?: Response }).context;
    const reply = context ? await context.json() : null;
    if (reply?.error) message = reply.error;
  } catch { /* keep the general message */ }
  return { data: null, error: message };
}
