import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { replyTcfOralInterviewTurn } from "@/lib/ai";

const bodySchema = z.object({
  level: z.enum(["A1", "A2", "B1", "B2"]).default("B2"),
  promptFr: z.string().trim().min(1).max(3000),
  userMessage: z.string().trim().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(["examiner", "candidate"]),
        text: z.string().max(1500),
      }),
    )
    .max(20)
    .default([]),
});

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Mensagem inválida." }, { status: 400 });
  }

  try {
    const result = await replyTcfOralInterviewTurn(parsed.data);
    return NextResponse.json(result, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Não foi possível responder na entrevista." },
      { status: 500 },
    );
  }
}
