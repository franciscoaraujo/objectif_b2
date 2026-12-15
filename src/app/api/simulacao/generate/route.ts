import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateTcfSimulationSection } from "@/lib/ai";

export const maxDuration = 60;

const bodySchema = z.object({
  section: z.enum(["co", "ce", "eo", "ee"]),
  level: z.enum(["A1", "A2", "B1", "B2"]).default("B2"),
  count: z.union([z.literal(5), z.literal(15), z.literal(39)]).optional(),
  useSources: z.boolean().default(true),
});

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
  }

  let sources: { title: string; page_count: number; extracted_text: string; pages_json: string[] | null }[] = [];
  if (parsed.data.useSources) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("study_sources")
      .select("title,page_count,extracted_text,pages_json")
      .eq("selected", true)
      .order("created_at", { ascending: false })
      .limit(4);
    sources = data ?? [];
  }

  try {
    const result = await generateTcfSimulationSection({
      section: parsed.data.section,
      level: parsed.data.level,
      count: parsed.data.count,
      sources,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Não foi possível gerar a simulação." },
      { status: 500 },
    );
  }
}
