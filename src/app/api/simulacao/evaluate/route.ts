import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { evaluateTcfOralResponse, evaluateWrittenResponse } from "@/lib/ai";
import { insertUniqueErrors } from "@/lib/error-log";

const bodySchema = z.object({
  section: z.enum(["ee", "eo"]),
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  level: z.enum(["A1", "A2", "B1", "B2"]).default("B2"),
  promptFr: z.string().trim().min(5),
  minWords: z.number().int().optional(),
  maxWords: z.number().int().optional(),
  text: z.string().trim().min(15, "Escreva ou transcreva ao menos 15 caracteres para avaliar.").max(6000),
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
  try {
    const result =
      d.section === "ee"
        ? await evaluateWrittenResponse({
            promptFr: d.promptFr,
            minWords: d.minWords ?? 120,
            maxWords: d.maxWords ?? 150,
            level: d.level,
            studentText: d.text,
          })
        : await evaluateTcfOralResponse({
            tache: d.tache,
            promptFr: d.promptFr,
            transcript: d.text,
            level: d.level,
          });

    const supabase = await createClient();
    const addedErrors = await insertUniqueErrors(supabase, result.errors);
    revalidatePath("/erros");

    return NextResponse.json({ result, addedErrors }, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Erro ao avaliar resposta." },
      { status: 500 },
    );
  }
}
