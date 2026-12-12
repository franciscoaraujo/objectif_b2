import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateExerciseSet } from "@/lib/ai";

const bodySchema = z.object({
  mode: z.enum(["qcm", "co", "ee", "eo"]),
  level: z.enum(["A1", "A2", "B1", "B2"]).default("A2"),
  skill: z.enum(["grammaire", "vocabulaire", "CO", "CE", "EE", "EO"]).default("grammaire"),
  count: z.coerce.number().int().min(3).max(10).default(5),
  tache: z.coerce.number().int().min(1).max(3).optional(),
  focus: z.string().trim().max(300).optional(),
  pageStart: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(1).optional()),
  pageEnd: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(1).optional()),
  sourceIds: z.array(z.uuid()).min(1, "Selecione ao menos um PDF."),
});

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
  }

  const d = parsed.data;
  const supabase = await createClient();
  const { data: sources, error: srcErr } = await supabase
    .from("study_sources")
    .select("id,title,page_count,extracted_text,pages_json")
    .in("id", d.sourceIds);

  if (srcErr) return NextResponse.json({ error: srcErr.message }, { status: 500 });
  if (!sources?.length) {
    return NextResponse.json({ error: "Nenhuma fonte selecionada encontrada." }, { status: 404 });
  }

  const resolvedSkill =
    d.mode === "co" ? "CO" : d.mode === "ee" ? "EE" : d.mode === "eo" ? "EO" : d.skill;

  try {
    const generated = await generateExerciseSet({
      sources,
      mode: d.mode,
      level: d.level,
      skill: resolvedSkill,
      count: d.count,
      tache: (d.tache as 1 | 2 | 3 | undefined) ?? 2,
      focus: d.focus,
      pageStart: d.pageStart,
      pageEnd: d.pageEnd,
    });

    const pageRange =
      d.pageStart || d.pageEnd ? `${d.pageStart ?? 1}–${d.pageEnd ?? "fim"}` : null;

    const { data: saved, error: saveErr } = await supabase
      .from("study_exercises")
      .insert({
        title: generated.title,
        mode: d.mode,
        level: d.level,
        skill: resolvedSkill,
        source_ids: sources.map((s) => s.id),
        page_range: pageRange,
        content_json: generated.content,
      })
      .select("*")
      .single();

    if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 500 });
    return NextResponse.json({ exercise: saved }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Erro ao gerar atividade com IA." },
      { status: 500 },
    );
  }
}
