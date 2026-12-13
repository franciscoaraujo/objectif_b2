import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { evaluateWrittenResponse } from "@/lib/ai";
import { insertUniqueErrors } from "@/lib/error-log";
import type { CefrLevel, EeContent } from "@/lib/types";

const bodySchema = z.object({
  text: z.string().trim().min(20, "Escreva ao menos 20 caracteres antes de enviar.").max(6000),
});

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Texto inválido." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: ex, error: fetchErr } = await supabase
    .from("study_exercises")
    .select("id,mode,level,content_json")
    .eq("id", id)
    .single<{ id: string; mode: string; level: CefrLevel; content_json: EeContent }>();

  if (fetchErr || !ex || ex.mode !== "ee") {
    return NextResponse.json({ error: "Atividade de escrita não encontrada." }, { status: 404 });
  }

  try {
    const evaluation = await evaluateWrittenResponse({
      promptFr: ex.content_json.prompt_fr,
      minWords: ex.content_json.min_words,
      maxWords: ex.content_json.max_words,
      level: ex.level,
      studentText: parsed.data.text,
    });

    const { data: updated, error: updErr } = await supabase
      .from("study_exercises")
      .update({
        submission_json: evaluation,
        score: evaluation.score,
        completed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    const addedErrors = await insertUniqueErrors(supabase, evaluation.errors);
    revalidatePath("/erros");

    return NextResponse.json({ exercise: updated, addedErrors }, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Erro ao corrigir redação." },
      { status: 500 },
    );
  }
}
