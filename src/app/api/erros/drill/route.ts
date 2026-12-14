import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@/lib/supabase/server";
import { generateErrorDrill } from "@/lib/ai";
import type { ErrorEntry } from "@/lib/types";

export async function POST() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const supabase = await createClient();
  const { data: pending } = await supabase
    .from("error_log")
    .select("category,wrong,correct,explanation")
    .eq("reviewed", false)
    .order("created_at", { ascending: false })
    .limit(12)
    .returns<Pick<ErrorEntry, "category" | "wrong" | "correct" | "explanation">[]>();

  let sourceErrors = pending ?? [];
  if (sourceErrors.length === 0) {
    const { data: recent } = await supabase
      .from("error_log")
      .select("category,wrong,correct,explanation")
      .order("created_at", { ascending: false })
      .limit(12)
      .returns<Pick<ErrorEntry, "category" | "wrong" | "correct" | "explanation">[]>();
    sourceErrors = recent ?? [];
  }

  if (sourceErrors.length === 0) {
    return NextResponse.json(
      { error: "Seu caderno de erros ainda está vazio. Registre ou pratique exercícios antes de gerar uma revisão." },
      { status: 400 },
    );
  }

  try {
    const items = await generateErrorDrill(sourceErrors);
    return NextResponse.json({ items, basedOn: sourceErrors.length }, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Não foi possível gerar o treino de erros." },
      { status: 500 },
    );
  }
}
