import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { extractText } from "unpdf";
import { createClient } from "@/lib/supabase/server";

const MAX_BYTES = 100 * 1024 * 1024; // 100 MB

const jsonPayloadSchema = z.object({
  title: z.string().trim().min(1).max(140),
  fileName: z.string().trim().min(1).max(180),
  fileSize: z.number().int().min(1).max(MAX_BYTES),
  totalPages: z.number().int().min(0).max(10000),
  pages: z.array(z.string()).min(1).max(10000),
});

function cleanText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  let title = "";
  let fileName = "";
  let fileSize = 0;
  let totalPages = 0;
  let pages: string[] = [];

  if (contentType.includes("application/json")) {
    const parsed = jsonPayloadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados do PDF inválidos." }, { status: 400 });
    }
    title = parsed.data.title;
    fileName = parsed.data.fileName;
    fileSize = parsed.data.fileSize;
    totalPages = parsed.data.totalPages;
    pages = parsed.data.pages.map(cleanText);
  } else {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Envie um PDF ou JSON válido." }, { status: 400 });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Selecione um arquivo PDF." }, { status: 400 });
    }
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      return NextResponse.json({ error: "Apenas arquivos PDF são aceitos." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json({ error: "O PDF deve ter até 100 MB." }, { status: 400 });
    }

    const rawTitle = String(formData.get("title") ?? "").trim();
    title = (rawTitle || file.name.replace(/\.pdf$/i, "")).slice(0, 140);
    fileName = file.name.slice(0, 180);
    fileSize = file.size;

    try {
      const buffer = await file.arrayBuffer();
      const result = await extractText(new Uint8Array(buffer), { mergePages: false });
      totalPages = result.totalPages ?? 0;
      const rawPages = Array.isArray(result.text) ? result.text : [String(result.text ?? "")];
      pages = rawPages.map(cleanText);
    } catch {
      return NextResponse.json(
        { error: "Não foi possível ler este PDF. Verifique se o arquivo não está corrompido ou protegido por senha." },
        { status: 422 },
      );
    }
  }

  const extractedText = pages.filter(Boolean).join("\n\n");
  if (extractedText.length < 20) {
    return NextResponse.json(
      { error: "Este PDF parece ser apenas imagem (sem texto selecionável). Use um PDF com texto ou OCR." },
      { status: 422 },
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("study_sources")
    .insert({
      title,
      file_name: fileName,
      file_size: fileSize,
      page_count: totalPages || pages.length,
      extracted_text: extractedText,
      pages_json: pages,
      selected: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Cria ou vincula automaticamente o material correspondente em Livros (/livros).
  await supabase.from("materials").upsert(
    {
      title: data.title.slice(0, 120),
      type: "gramatica",
      source_id: data.id,
    },
    { onConflict: "user_id,title" },
  );

  return NextResponse.json({ source: data }, { status: 201 });
}
