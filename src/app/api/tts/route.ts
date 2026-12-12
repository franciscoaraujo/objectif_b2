import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";

export async function GET(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const text = (searchParams.get("q") ?? "").trim();
  if (!text || text.length > 220) {
    return NextResponse.json({ error: "Texto inválido para áudio." }, { status: 400 });
  }

  const upstream = `https://translate.google.com/translate_tts?ie=UTF-8&tl=fr&client=tw-ob&q=${encodeURIComponent(text)}`;
  try {
    const res = await fetch(upstream, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        Referer: "https://translate.google.com/",
      },
    });
    if (!res.ok) {
      return NextResponse.json({ error: "Falha ao gerar áudio." }, { status: 502 });
    }
    const audio = await res.arrayBuffer();
    return new NextResponse(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Serviço de áudio indisponível." }, { status: 502 });
  }
}
