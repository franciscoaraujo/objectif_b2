import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { transcribeFrenchAudio } from "@/lib/ai";

export const maxDuration = 60;

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof Blob) || file.size === 0) {
    return NextResponse.json({ error: "Nenhum áudio enviado." }, { status: 400 });
  }
  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: "Áudio excede o limite de 15 MB." }, { status: 400 });
  }

  try {
    const text = await transcribeFrenchAudio(file);
    return NextResponse.json({ text }, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Não foi possível transcrever o áudio." },
      { status: 500 },
    );
  }
}
