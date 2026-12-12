import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateVocabularyFromSources } from "@/lib/ai";

const bodySchema = z.object({
  sourceIds: z.array(z.uuid()).min(1, "Selecione ao menos um PDF."),
  level: z.enum(["A1", "A2", "B1", "B2"]).default("A2"),
  count: z.coerce.number().int().min(5).max(25).default(10),
  topic: z.string().trim().max(200).optional(),
  pageStart: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(1).optional()),
  pageEnd: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(1).optional()),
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
  const [{ data: sources, error: srcErr }, { data: existing }] = await Promise.all([
    supabase
      .from("study_sources")
      .select("id,title,page_count,extracted_text,pages_json")
      .in("id", d.sourceIds),
    supabase.from("vocabulary").select("word"),
  ]);

  if (srcErr) return NextResponse.json({ error: srcErr.message }, { status: 500 });
  if (!sources?.length) {
    return NextResponse.json({ error: "Nenhuma das fontes selecionadas foi encontrada." }, { status: 404 });
  }

  try {
    const generated = await generateVocabularyFromSources({
      sources,
      level: d.level,
      count: d.count,
      topic: d.topic,
      pageStart: d.pageStart,
      pageEnd: d.pageEnd,
    });

    const existingWords = new Set((existing ?? []).map((w) => w.word.toLowerCase()));
    const toInsert = generated.filter((g) => !existingWords.has(g.word.toLowerCase()));

    if (toInsert.length === 0) {
      return NextResponse.json({ added: [], skipped: generated.length }, { status: 200 });
    }

    const { data: inserted, error: insErr } = await supabase
      .from("vocabulary")
      .insert(
        toInsert.map((w) => ({
          word: w.word.slice(0, 120),
          gender: w.gender,
          translation: w.translation.slice(0, 200),
          example: w.example ? w.example.slice(0, 500) : null,
        })),
      )
      .select("*");

    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
    return NextResponse.json(
      { added: inserted ?? [], skipped: generated.length - (inserted?.length ?? 0) },
      { status: 201 },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Erro ao gerar vocabulário." },
      { status: 500 },
    );
  }
}
