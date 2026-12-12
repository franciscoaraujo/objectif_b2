import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateStudyPlanFromSources } from "@/lib/ai";

const bodySchema = z.object({
  goal: z.string().trim().min(3, "Descreva o objetivo do plano.").max(400),
  weeks: z.coerce.number().int().min(1).max(26).default(4),
  hoursPerWeek: z.coerce.number().int().min(1).max(40).default(10),
  sourceIds: z.array(z.uuid()).min(1, "Selecione ao menos um PDF como referência."),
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

  const supabase = await createClient();
  const { data: sources, error: srcError } = await supabase
    .from("study_sources")
    .select("id,title,page_count,extracted_text")
    .in("id", parsed.data.sourceIds);

  if (srcError) return NextResponse.json({ error: srcError.message }, { status: 500 });
  if (!sources?.length) {
    return NextResponse.json({ error: "Nenhuma das fontes selecionadas foi encontrada." }, { status: 404 });
  }

  try {
    const planData = await generateStudyPlanFromSources({
      sources,
      goal: parsed.data.goal,
      weeks: parsed.data.weeks,
      hoursPerWeek: parsed.data.hoursPerWeek,
    });

    const title =
      parsed.data.goal.length > 72 ? `${parsed.data.goal.slice(0, 69)}…` : parsed.data.goal;

    const { data: saved, error: saveError } = await supabase
      .from("study_ai_plans")
      .insert({
        title,
        goal: parsed.data.goal,
        source_ids: sources.map((s) => s.id),
        plan_json: planData,
      })
      .select("*")
      .single();

    if (saveError) return NextResponse.json({ error: saveError.message }, { status: 500 });
    return NextResponse.json({ plan: saved }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Erro ao gerar plano com IA." },
      { status: 500 },
    );
  }
}
