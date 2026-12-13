import type { SupabaseClient } from "@supabase/supabase-js";
import type { ErrorCategory } from "./types";

export type NewErrorInput = {
  category: ErrorCategory;
  wrong: string;
  correct: string;
  explanation?: string | null;
};

/**
 * Insere erros em `error_log` evitando duplicatas exatas no campo `wrong` (case-insensitive).
 * Retorna quantos novos registros foram inseridos.
 */
export async function insertUniqueErrors(supabase: SupabaseClient, items: NewErrorInput[]): Promise<number> {
  const clean = items
    .map((item) => ({
      category: item.category,
      wrong: item.wrong.trim().slice(0, 500),
      correct: item.correct.trim().slice(0, 500),
      explanation: item.explanation?.trim() ? item.explanation.trim().slice(0, 2000) : null,
    }))
    .filter((item) => item.wrong.length > 0 && item.correct.length > 0);

  if (clean.length === 0) return 0;

  const { data: existing } = await supabase.from("error_log").select("wrong");
  const seen = new Set((existing ?? []).map((r: { wrong: string }) => r.wrong.trim().toLowerCase()));

  const unique: typeof clean = [];
  for (const item of clean) {
    const key = item.wrong.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  if (unique.length === 0) return 0;

  const { error } = await supabase.from("error_log").insert(unique);
  if (error) throw new Error(error.message);
  return unique.length;
}
