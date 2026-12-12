import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { askSourcesWithAI } from "@/lib/ai";

const bodySchema = z.object({
  question: z.string().trim().min(2, "Digite uma pergunta.").max(1500),
  sourceIds: z.array(z.uuid()).min(1, "Marque ao menos um PDF como referência."),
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
  const [{ data: sources, error: srcErr }, { data: history }] = await Promise.all([
    supabase
      .from("study_sources")
      .select("id,title,page_count,extracted_text")
      .in("id", parsed.data.sourceIds),
    supabase
      .from("study_ai_messages")
      .select("role,content")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  if (srcErr) return NextResponse.json({ error: srcErr.message }, { status: 500 });
  if (!sources?.length) {
    return NextResponse.json({ error: "Nenhuma das fontes selecionadas foi encontrada." }, { status: 404 });
  }

  try {
    const answer = await askSourcesWithAI({
      sources,
      question: parsed.data.question,
      history: ((history ?? []) as { role: "user" | "assistant"; content: string }[]).reverse(),
    });

    const sourceTitles = sources.map((s) => s.title);
    const { data: inserted, error: insErr } = await supabase
      .from("study_ai_messages")
      .insert([
        { role: "user", content: parsed.data.question, source_titles: sourceTitles },
        { role: "assistant", content: answer, source_titles: sourceTitles },
      ])
      .select("*");

    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
    return NextResponse.json({ messages: inserted ?? [] }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Erro ao consultar a IA." },
      { status: 500 },
    );
  }
}
