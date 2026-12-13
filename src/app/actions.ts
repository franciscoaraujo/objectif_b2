"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@/lib/supabase/server";
import { testAiConfig } from "@/lib/ai";
import { insertUniqueErrors } from "@/lib/error-log";
import type { ErrorCategory, QcmQuestion, Skill } from "@/lib/types";
import { sm2, type Sm2Quality } from "@/lib/sm2";
import { TOTAL_WEEKS, planWeek, todayISO } from "@/lib/dates";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui";

/* ───────── utilitários ───────── */
const SKILLS = ["grammaire", "vocabulaire", "CO", "CE", "EE", "EO"] as const;
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const emptyToUndef = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : v);
const optText = (max = 2000) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());
const optUuid = z.preprocess(emptyToUndef, z.uuid("Identificador inválido.").optional());
const optInt = (min: number, max: number, label: string) =>
  z.preprocess(
    emptyToUndef,
    z.coerce
      .number({ error: `${label}: informe um número.` })
      .int(`${label}: use um número inteiro.`)
      .min(min, `${label}: mínimo ${min}.`)
      .max(max, `${label}: máximo ${max}.`)
      .optional(),
  );

async function context() {
  const { userId } = await auth();
  if (!userId) throw new Error("Sessão expirada. Entre novamente.");
  const supabase = await createClient();
  return { supabase, userId };
}

function validationError(error: z.ZodError): ActionState {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return { ok: false, message: "Corrija os campos abaixo:", errors };
}

async function run(
  formData: FormData,
  schema: z.ZodType,
  paths: string[],
  op: (ctx: Awaited<ReturnType<typeof context>>, data: never) => Promise<{ message: string } | null>,
): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const ctx = await context();
    const err = await op(ctx, parsed.data as never);
    if (err) return { ok: false, message: err.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  paths.forEach((p) => revalidatePath(p));
  return { ok: true };
}

const fail = (e: { message: string } | null) => (e ? { message: e.message } : null);

/* ───────── Sessões ───────── */
const sessionSchema = z.object({
  id: optUuid,
  date: dateStr,
  duration_min: z.coerce.number({ error: "Informe a duração." }).int().min(1, "Duração mínima: 1 min.").max(1440, "Duração máxima: 24 h."),
  skill: z.enum(SKILLS, { error: "Escolha a habilidade." }),
  material_id: optUuid,
  chapter_id: optUuid,
  pages: optText(60),
  notes: optText(2000),
});

export async function saveSession(_: ActionState, formData: FormData) {
  return run(formData, sessionSchema, ["/", "/sessoes", "/estatisticas", "/rotina"], async ({ supabase }, d: z.infer<typeof sessionSchema>) => {
    const { id, ...values } = d;
    const row = {
      ...values,
      material_id: values.material_id ?? null,
      chapter_id: values.chapter_id ?? null,
      pages: values.pages ?? null,
      notes: values.notes ?? null,
    };
    const { error } = id
      ? await supabase.from("study_sessions").update(row).eq("id", id)
      : await supabase.from("study_sessions").insert(row);
    return fail(error);
  });
}

export async function deleteSession(id: string): Promise<ActionState> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Identificador inválido." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from("study_sessions").delete().eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  ["/", "/sessoes", "/estatisticas"].forEach((p) => revalidatePath(p));
  return { ok: true };
}

/* ───────── Livros ───────── */
const materialSchema = z.object({
  title: z.string().trim().min(2, "Informe o título.").max(120),
  type: z.enum(["gramatica", "exercicios", "metodo", "audio", "simulado"], { error: "Escolha o tipo." }),
  level: z.preprocess(emptyToUndef, z.enum(["A1", "A2", "B1", "B2"]).optional()),
});
export async function saveMaterial(_: ActionState, formData: FormData) {
  return run(formData, materialSchema, ["/livros", "/sessoes"], async ({ supabase }, d: z.infer<typeof materialSchema>) => {
    const { error } = await supabase.from("materials").insert({ ...d, level: d.level ?? null });
    return error?.code === "23505" ? { message: "Já existe um material com esse título." } : fail(error);
  });
}

const chapterSchema = z
  .object({
    id: optUuid,
    material_id: z.uuid("Material inválido."),
    number: z.coerce.number({ error: "Informe o número." }).int().min(0).max(999),
    title: z.string().trim().min(1, "Informe o título.").max(160),
    page_start: optInt(0, 5000, "Página inicial"),
    page_end: optInt(0, 5000, "Página final"),
  })
  .refine((d) => d.page_start === undefined || d.page_end === undefined || d.page_end >= d.page_start, {
    path: ["page_end"],
    message: "A página final deve ser maior ou igual à inicial.",
  });
export async function saveChapter(_: ActionState, formData: FormData) {
  return run(formData, chapterSchema, ["/livros"], async ({ supabase }, d: z.infer<typeof chapterSchema>) => {
    const { id, ...v } = d;
    const row = { ...v, page_start: v.page_start ?? null, page_end: v.page_end ?? null };
    const { error } = id
      ? await supabase.from("chapters").update(row).eq("id", id)
      : await supabase.from("chapters").insert(row);
    return error?.code === "23505" ? { message: "Já existe um capítulo com esse número neste material." } : fail(error);
  });
}

const bulkSchema = z.object({
  material_id: z.uuid(),
  count: z.coerce.number({ error: "Informe a quantidade." }).int().min(1).max(100, "Máximo de 100 capítulos."),
  prefix: z.string().trim().min(1, "Informe o prefixo.").max(40),
});
export async function bulkCreateChapters(_: ActionState, formData: FormData) {
  return run(formData, bulkSchema, ["/livros"], async ({ supabase }, d: z.infer<typeof bulkSchema>) => {
    const { data: last } = await supabase
      .from("chapters")
      .select("number")
      .eq("material_id", d.material_id)
      .order("number", { ascending: false })
      .limit(1);
    const start = (last?.[0]?.number ?? 0) + 1;
    const rows = Array.from({ length: d.count }, (_, i) => ({
      material_id: d.material_id,
      number: start + i,
      title: `${d.prefix} ${start + i}`,
    }));
    const { error } = await supabase.from("chapters").insert(rows);
    return fail(error);
  });
}

export async function setChapterStatus(id: string, status: string): Promise<ActionState> {
  const parsed = z
    .object({ id: z.uuid(), status: z.enum(["nao_iniciado", "em_andamento", "concluido"]) })
    .safeParse({ id, status });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase
      .from("chapters")
      .update({
        status: parsed.data.status,
        completed_at: parsed.data.status === "concluido" ? new Date().toISOString() : null,
      })
      .eq("id", parsed.data.id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/livros");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteChapter(id: string): Promise<ActionState> {
  return simpleDelete("chapters", id, ["/livros"]);
}

export async function deleteMaterial(id: string): Promise<ActionState> {
  return simpleDelete("materials", id, ["/livros", "/sessoes"]);
}

/* ───────── Rotina ───────── */
export async function toggleBlock(blockId: string, weekStart: string, done: boolean): Promise<ActionState> {
  const parsed = z.object({ blockId: z.uuid(), weekStart: dateStr, done: z.boolean() }).safeParse({ blockId, weekStart, done });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase, userId } = await context();
    const { error } = await supabase.from("block_completions").upsert(
      { user_id: userId, block_id: blockId, week_start_date: weekStart, done },
      { onConflict: "block_id,week_start_date" },
    );
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/rotina");
  revalidatePath("/");
  return { ok: true };
}

const blockSchema = z.object({
  weekday: z.coerce.number().int().min(1, "Escolha o dia.").max(7),
  skill: z.enum(SKILLS, { error: "Escolha a habilidade." }),
  duration_min: z.coerce.number({ error: "Informe a duração." }).int().min(5, "Mínimo 5 min.").max(600, "Máximo 10 h."),
  description: optText(160),
});
export async function saveBlock(_: ActionState, formData: FormData) {
  return run(formData, blockSchema, ["/rotina", "/"], async ({ supabase }, d: z.infer<typeof blockSchema>) => {
    const { data: last } = await supabase
      .from("weekly_blocks")
      .select("position")
      .eq("weekday", d.weekday)
      .order("position", { ascending: false })
      .limit(1);
    const { error } = await supabase.from("weekly_blocks").insert({
      ...d,
      description: d.description ?? "",
      position: (last?.[0]?.position ?? 0) + 1,
    });
    return fail(error);
  });
}
export async function deleteBlock(id: string): Promise<ActionState> {
  return simpleDelete("weekly_blocks", id, ["/rotina", "/"]);
}

/* ───────── Checkpoints e simulados ───────── */
export async function toggleCheckpoint(id: string, done: boolean): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), done: z.boolean() }).safeParse({ id, done });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase
      .from("checkpoints")
      .update({ done, done_at: done ? new Date().toISOString() : null })
      .eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/checkpoints");
  revalidatePath("/");
  return { ok: true };
}

const examSchema = z
  .object({
    id: optUuid,
    checkpoint_id: optUuid,
    date: dateStr,
    co: optInt(0, 699, "CO"),
    ce: optInt(0, 699, "CE"),
    ee: optInt(0, 20, "EE"),
    eo: optInt(0, 20, "EO"),
    notes: optText(1000),
  })
  .refine((d) => [d.co, d.ce, d.ee, d.eo].some((v) => v !== undefined), {
    path: ["co"],
    message: "Informe ao menos uma nota.",
  });
export async function saveMockExam(_: ActionState, formData: FormData) {
  return run(formData, examSchema, ["/checkpoints", "/estatisticas", "/"], async ({ supabase }, d: z.infer<typeof examSchema>) => {
    const { id, ...v } = d;
    const row = {
      checkpoint_id: v.checkpoint_id ?? null,
      date: v.date,
      co: v.co ?? null,
      ce: v.ce ?? null,
      ee: v.ee ?? null,
      eo: v.eo ?? null,
      notes: v.notes ?? null,
    };
    const { error } = id
      ? await supabase.from("mock_exams").update(row).eq("id", id)
      : await supabase.from("mock_exams").insert(row);
    if (error) return fail(error);
    if (row.checkpoint_id) {
      await supabase
        .from("checkpoints")
        .update({ done: true, done_at: new Date().toISOString() })
        .eq("id", row.checkpoint_id);
    }
    return null;
  });
}
export async function deleteMockExam(id: string): Promise<ActionState> {
  return simpleDelete("mock_exams", id, ["/checkpoints", "/estatisticas"]);
}

/* ───────── Caderno de erros ───────── */
const errorSchema = z.object({
  id: optUuid,
  category: z.enum(["gramatica", "conjugacao", "vocabulario", "ortografia", "preposicao", "pronuncia", "compreensao", "outro"], {
    error: "Escolha a categoria.",
  }),
  wrong: z.string().trim().min(1, "Informe o erro.").max(500),
  correct: z.string().trim().min(1, "Informe a forma correta.").max(500),
  explanation: optText(2000),
});
export async function saveError(_: ActionState, formData: FormData) {
  return run(formData, errorSchema, ["/erros"], async ({ supabase }, d: z.infer<typeof errorSchema>) => {
    const { id, ...v } = d;
    const row = { ...v, explanation: v.explanation ?? null };
    const { error } = id
      ? await supabase.from("error_log").update(row).eq("id", id)
      : await supabase.from("error_log").insert(row);
    return fail(error);
  });
}
export async function toggleErrorReviewed(id: string, reviewed: boolean): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), reviewed: z.boolean() }).safeParse({ id, reviewed });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from("error_log").update({ reviewed }).eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/erros");
  return { ok: true };
}
export async function deleteError(id: string): Promise<ActionState> {
  return simpleDelete("error_log", id, ["/erros"]);
}

/* ───────── Vocabulário ───────── */
const wordSchema = z.object({
  id: optUuid,
  word: z.string().trim().min(1, "Informe a palavra.").max(120),
  gender: z.enum(["m", "f", "m_f", "nenhum"], { error: "Escolha o gênero." }),
  translation: z.string().trim().min(1, "Informe a tradução.").max(200),
  example: optText(500),
});
export async function saveWord(_: ActionState, formData: FormData) {
  return run(formData, wordSchema, ["/vocabulario"], async ({ supabase }, d: z.infer<typeof wordSchema>) => {
    const { id, ...v } = d;
    const row = { ...v, example: v.example ?? null };
    const { error } = id
      ? await supabase.from("vocabulary").update(row).eq("id", id)
      : await supabase.from("vocabulary").insert(row);
    return error?.code === "23505" ? { message: "Essa palavra já está no vocabulário." } : fail(error);
  });
}
export async function deleteWord(id: string): Promise<ActionState> {
  return simpleDelete("vocabulary", id, ["/vocabulario"]);
}

export async function reviewWord(id: string, quality: number): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), quality: z.union([z.literal(0), z.literal(3), z.literal(4), z.literal(5)]) }).safeParse({ id, quality });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { data: w, error: e1 } = await supabase
      .from("vocabulary")
      .select("ease, repetitions, interval_days")
      .eq("id", id)
      .single();
    if (e1 || !w) return { ok: false, message: e1?.message ?? "Palavra não encontrada." };
    const next = sm2(
      { ease: Number(w.ease), repetitions: w.repetitions, interval_days: w.interval_days },
      parsed.data.quality as Sm2Quality,
    );
    const { error } = await supabase.from("vocabulary").update(next).eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/vocabulario");
  return { ok: true };
}

/* ───────── comum ───────── */
async function simpleDelete(
  table:
    | "materials"
    | "chapters"
    | "weekly_blocks"
    | "mock_exams"
    | "error_log"
    | "vocabulary"
    | "study_sources"
    | "study_ai_plans"
    | "study_exercises"
    | "ai_settings",
  id: string,
  paths: string[],
): Promise<ActionState> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Identificador inválido." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  paths.forEach((p) => revalidatePath(p));
  return { ok: true };
}


/* ───────── perfil / plano (datas definidas pelo aluno) ───────── */
const planSchema = z
  .object({
    plan_start: dateStr,
    exam_date: z.preprocess(emptyToUndef, dateStr.optional()),
    weekly_goal_h: z.coerce
      .number({ error: "Meta semanal: informe um número." })
      .min(1, "Meta semanal: mínimo 1 h.")
      .max(70, "Meta semanal: máximo 70 h."),
  })
  .refine((d) => !d.exam_date || d.exam_date >= d.plan_start, {
    path: ["exam_date"],
    message: "A data da prova deve ser igual ou posterior ao início do plano.",
  });

function planArgs(d: z.infer<typeof planSchema>) {
  return {
    p_plan_start: d.plan_start,
    p_exam_date: d.exam_date ?? null,
    p_weekly_goal_min: Math.round(d.weekly_goal_h * 60),
  };
}

/**
 * Datas do plano não podem ser retroativas: só hoje ou depois.
 * Uma data já salva no passado pode ser mantida (o plano que já começou continua válido).
 */
function pastDateError(
  d: { plan_start: string; exam_date?: string },
  current: { plan_start: string; exam_date: string | null } | null,
): ActionState {
  const today = todayISO();
  const errors: Record<string, string> = {};
  if (d.plan_start < today && d.plan_start !== current?.plan_start) {
    errors.plan_start = "Início do plano: escolha hoje ou uma data futura.";
  }
  if (d.exam_date && d.exam_date < today && d.exam_date !== current?.exam_date) {
    errors.exam_date = "Data da prova: escolha hoje ou uma data futura.";
  }
  return Object.keys(errors).length ? { ok: false, message: "Corrija os campos abaixo:", errors } : null;
}

/** Primeiro acesso: monta o plano com as datas escolhidas pelo aluno. */
export async function startPlan(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = planSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationError(parsed.error);
  const past = pastDateError(parsed.data, null);
  if (past) return past;
  try {
    const { supabase } = await context();
    const { error } = await supabase.rpc("seed_user_data", planArgs(parsed.data));
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/", "layout");
  redirect("/");
}

export async function saveProfile(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = planSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const { supabase, userId } = await context();
    const current = await supabase
      .from("profiles")
      .select("plan_start,exam_date")
      .eq("user_id", userId)
      .single<{ plan_start: string; exam_date: string | null }>();
    if (current.error) return { ok: false, message: current.error.message };
    const past = pastDateError(parsed.data, current.data);
    if (past) return past;
    const { error } = await supabase.rpc("update_plan", planArgs(parsed.data));
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  ["/", "/estatisticas", "/checkpoints", "/perfil"].forEach((p) => revalidatePath(p));
  return { ok: true, message: "Plano atualizado." };
}

/** O aluno define a data de cada checkpoint; a semana do plano é recalculada a partir dela. */
const checkpointDateSchema = z.object({ id: z.uuid("Identificador inválido."), date: dateStr });
export async function saveCheckpointDate(_: ActionState, formData: FormData) {
  return run(formData, checkpointDateSchema, ["/checkpoints", "/"], async ({ supabase, userId }, d: z.infer<typeof checkpointDateSchema>) => {
    const current = await supabase.from("checkpoints").select("date").eq("id", d.id).single<{ date: string }>();
    if (current.error) return fail(current.error);
    if (d.date < todayISO() && d.date !== current.data.date) {
      return { message: "Escolha hoje ou uma data futura." };
    }
    const profile = await supabase.from("profiles").select("plan_start").eq("user_id", userId).single<{ plan_start: string }>();
    if (profile.error) return fail(profile.error);
    const week = Math.min(Math.max(planWeek(d.date, profile.data.plan_start), 1), TOTAL_WEEKS);
    const { error } = await supabase.from("checkpoints").update({ date: d.date, week }).eq("id", d.id);
    return error ? fail(error) : null;
  });
}

/* ───────── Material IA (fontes PDF, planos e chat) ───────── */
export async function toggleStudySource(id: string, selected: boolean): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), selected: z.boolean() }).safeParse({ id, selected });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from("study_sources").update({ selected }).eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/material-ia");
  return { ok: true };
}

export async function deleteStudySource(id: string): Promise<ActionState> {
  return simpleDelete("study_sources", id, ["/material-ia"]);
}

export async function deleteStudyAiPlan(id: string): Promise<ActionState> {
  return simpleDelete("study_ai_plans", id, ["/material-ia"]);
}

export async function clearStudyAiChat(): Promise<ActionState> {
  try {
    const { supabase, userId } = await context();
    const { error } = await supabase.from("study_ai_messages").delete().eq("user_id", userId);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/material-ia");
  return { ok: true };
}

export async function addAiStepToRoutine(input: {
  weekday: number;
  skill: (typeof SKILLS)[number];
  duration_min: number;
  description: string;
}): Promise<ActionState> {
  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Dados inválidos para bloco de rotina." };
  try {
    const { supabase } = await context();
    const { data: last } = await supabase
      .from("weekly_blocks")
      .select("position")
      .eq("weekday", parsed.data.weekday)
      .order("position", { ascending: false })
      .limit(1);
    const { error } = await supabase.from("weekly_blocks").insert({
      ...parsed.data,
      description: parsed.data.description ?? "",
      position: (last?.[0]?.position ?? 0) + 1,
    });
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/rotina");
  revalidatePath("/");
  return { ok: true, message: "Adicionado à rotina semanal." };
}

/* ───────── Configurações de IA ───────── */
const aiSettingSchema = z
  .object({
    id: optUuid,
    provider: z.enum(["gemini", "openai", "anthropic", "openai_compatible"], { error: "Escolha o provedor." }),
    label: z.string().trim().min(2, "Informe um nome.").max(80),
    model: z.string().trim().min(2, "Informe o modelo.").max(120),
    api_key: optText(400),
    base_url: z.preprocess(
      emptyToUndef,
      z.string().trim().url("URL base inválida (inclua http:// ou https://).").max(300).optional(),
    ),
    is_active: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
  })
  .refine((d) => d.provider !== "openai_compatible" || Boolean(d.base_url), {
    path: ["base_url"],
    message: "Informe a URL base para provedor compatível com OpenAI.",
  });

export async function saveAiSetting(_: ActionState, formData: FormData) {
  return run(
    formData,
    aiSettingSchema,
    ["/configuracoes-ia", "/material-ia"],
    async ({ supabase, userId }, d: z.infer<typeof aiSettingSchema>) => {
      const { id, api_key, base_url, is_active, ...rest } = d;

      // Se é a primeira configuração do usuário, ativa automaticamente.
      let shouldActivate = is_active;
      if (!id && !shouldActivate) {
        const { count } = await supabase.from("ai_settings").select("id", { count: "exact", head: true });
        if ((count ?? 0) === 0) shouldActivate = true;
      }

      if (!id && rest.provider !== "openai_compatible" && !api_key) {
        return { message: "Informe a chave de API (API Key) para este provedor." };
      }

      if (shouldActivate) {
        await supabase.from("ai_settings").update({ is_active: false }).eq("user_id", userId);
      }

      const payload: Record<string, unknown> = {
        ...rest,
        base_url: base_url ?? null,
        is_active: shouldActivate,
        updated_at: new Date().toISOString(),
      };
      if (api_key) payload.api_key = api_key;

      const { error } = id
        ? await supabase.from("ai_settings").update(payload).eq("id", id)
        : await supabase.from("ai_settings").insert({ ...payload, api_key: api_key ?? null });

      return fail(error);
    },
  );
}

export async function activateAiSetting(id: string): Promise<ActionState> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Identificador inválido." };
  try {
    const { supabase, userId } = await context();
    await supabase.from("ai_settings").update({ is_active: false }).eq("user_id", userId);
    const { error } = await supabase
      .from("ai_settings")
      .update({ is_active: true, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/configuracoes-ia");
  revalidatePath("/material-ia");
  return { ok: true };
}

export async function deleteAiSetting(id: string): Promise<ActionState> {
  return simpleDelete("ai_settings", id, ["/configuracoes-ia", "/material-ia"]);
}

export async function testAiSettingConnection(id: string): Promise<ActionState> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Identificador inválido." };
  try {
    const { supabase } = await context();
    const { data, error } = await supabase
      .from("ai_settings")
      .select("provider,label,model,api_key,base_url")
      .eq("id", id)
      .single<{
        provider: "gemini" | "openai" | "anthropic" | "openai_compatible";
        label: string;
        model: string;
        api_key: string | null;
        base_url: string | null;
      }>();
    if (error || !data) return { ok: false, message: "Configuração não encontrada." };

    const reply = await testAiConfig({
      provider: data.provider,
      label: data.label,
      model: data.model,
      apiKey: (data.api_key ?? "").trim(),
      baseUrl: data.base_url,
      source: "database",
    });
    return { ok: true, message: `Conexão OK (${data.model}): ${reply.slice(0, 60)}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Falha ao testar conexão." };
  }
}

/* ───────── Exercícios IA & Integração pedagógica ───────── */
export async function deleteStudyExercise(id: string): Promise<ActionState> {
  return simpleDelete("study_exercises", id, ["/material-ia"]);
}

export async function saveQcmAttempt(
  id: string,
  answers: number[],
  correctCount: number,
  total: number,
): Promise<ActionState> {
  const parsed = z
    .object({
      id: z.uuid(),
      answers: z.array(z.number().int().min(-1).max(3)),
      correctCount: z.number().int().min(0),
      total: z.number().int().min(1),
    })
    .safeParse({ id, answers, correctCount, total });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  let addedErrors = 0;
  try {
    const { supabase } = await context();
    const score = Math.round((correctCount / total) * 1000) / 100; // 0..10 ou %
    const { data: ex, error: fetchErr } = await supabase
      .from("study_exercises")
      .select("mode,skill,content_json")
      .eq("id", id)
      .single<{ mode: string; skill: Skill; content_json: { questions?: QcmQuestion[] } }>();
    if (fetchErr || !ex) return { ok: false, message: "Atividade não encontrada." };

    const { error } = await supabase
      .from("study_exercises")
      .update({
        submission_json: { answers, correct_count: correctCount, total },
        score,
        completed_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) return { ok: false, message: error.message };

    // Registra automaticamente no Caderno de erros todas as questões erradas.
    const questions = Array.isArray(ex.content_json?.questions) ? ex.content_json.questions : [];
    const category: ErrorCategory =
      ex.skill === "vocabulaire" ? "vocabulario" : ex.mode === "co" ? "compreensao" : "gramatica";
    const wrongItems = questions
      .map((q, idx) => {
        const chosen = answers[idx] ?? -1;
        if (chosen === q.correct_index) return null;
        return {
          category,
          wrong: chosen >= 0 && q.options[chosen] ? `${q.question} → ${q.options[chosen]}` : q.question,
          correct: q.options[q.correct_index] ?? "",
          explanation: q.explanation,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    addedErrors = await insertUniqueErrors(supabase, wrongItems);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/material-ia");
  revalidatePath("/erros");
  return {
    ok: true,
    message:
      addedErrors > 0
        ? `${addedErrors} ${addedErrors === 1 ? "erro salvo" : "erros salvos"} automaticamente no Caderno de erros.`
        : undefined,
  };
}

export async function saveEoNotes(id: string, notes: string): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), notes: z.string().trim().max(4000) }).safeParse({ id, notes });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase
      .from("study_exercises")
      .update({
        submission_json: { notes: parsed.data.notes },
        completed_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/material-ia");
  return { ok: true, message: "Treino oral salvo." };
}

export async function quickAddErrorFromAi(input: {
  category: z.infer<typeof errorSchema.shape.category>;
  wrong: string;
  correct: string;
  explanation?: string;
}): Promise<ActionState> {
  const parsed = errorSchema.omit({ id: true }).safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from("error_log").insert({
      ...parsed.data,
      explanation: parsed.data.explanation ?? null,
    });
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/erros");
  return { ok: true, message: "Enviado para o Caderno de erros." };
}

export async function quickAddVocabFromAi(input: {
  word: string;
  gender: "m" | "f" | "m_f" | "nenhum";
  translation: string;
  example?: string;
}): Promise<ActionState> {
  const parsed = wordSchema.omit({ id: true }).safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from("vocabulary").insert({
      ...parsed.data,
      example: parsed.data.example ?? null,
    });
    if (error?.code === "23505") return { ok: false, message: "Essa palavra já está no seu vocabulário." };
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  revalidatePath("/vocabulario");
  return { ok: true, message: "Adicionado ao Vocabulário (SM-2)." };
}

export async function logPracticeSession(input: {
  skill: (typeof SKILLS)[number];
  duration_min: number;
  notes: string;
}): Promise<ActionState> {
  const parsed = z
    .object({
      skill: z.enum(SKILLS),
      duration_min: z.number().int().min(1).max(600),
      notes: z.string().trim().max(500),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };
  try {
    const { supabase } = await context();
    const { error } = await supabase.from("study_sessions").insert({
      date: todayISO(),
      duration_min: parsed.data.duration_min,
      skill: parsed.data.skill,
      notes: parsed.data.notes || null,
    });
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  ["/", "/sessoes", "/estatisticas"].forEach((p) => revalidatePath(p));
  return { ok: true, message: "Sessão registrada no seu histórico." };
}

export async function recordSimulationScore(input: {
  co?: number | null;
  ce?: number | null;
  ee?: number | null;
  eo?: number | null;
  notes?: string;
}): Promise<ActionState> {
  const parsed = z
    .object({
      co: z.number().int().min(0).max(699).nullable().optional(),
      ce: z.number().int().min(0).max(699).nullable().optional(),
      ee: z.number().min(0).max(20).nullable().optional(),
      eo: z.number().min(0).max(20).nullable().optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Notas inválidas." };

  const d = parsed.data;
  if ([d.co, d.ce, d.ee, d.eo].every((v) => v == null)) {
    return { ok: false, message: "Informe ao menos uma nota para registrar." };
  }

  try {
    const { supabase } = await context();
    const { error } = await supabase.from("mock_exams").insert({
      date: todayISO(),
      co: d.co ?? null,
      ce: d.ce ?? null,
      ee: d.ee != null ? Math.round(d.ee) : null,
      eo: d.eo != null ? Math.round(d.eo) : null,
      notes: d.notes ?? "Simulação TCF no portal",
    });
    if (error) return { ok: false, message: error.message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Erro inesperado." };
  }
  ["/", "/checkpoints", "/estatisticas"].forEach((p) => revalidatePath(p));
  return { ok: true, message: "Nota salva no histórico de simulados!" };
}
