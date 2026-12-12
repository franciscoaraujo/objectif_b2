import { createClient, must } from "@/lib/queries";
import { resolveActiveAiConfig } from "@/lib/ai";
import type { VocabWord } from "@/lib/types";
import { PageHeader } from "@/components/layout-parts";
import { VocabularyClient } from "./vocabulary-client";

export const metadata = { title: "Vocabulário" };

export default async function VocabularyPage() {
  const supabase = await createClient();
  const [words, sources, activeAi] = await Promise.all([
    supabase.from("vocabulary").select("*").order("next_review_at").then(must<VocabWord[]>),
    supabase
      .from("study_sources")
      .select("id,title,page_count,selected")
      .order("created_at", { ascending: false })
      .then(must<{ id: string; title: string; page_count: number; selected: boolean }[]>),
    resolveActiveAiConfig(),
  ]);
  return (
    <>
      <PageHeader eyebrow="Memorização" title="Vocabulário" subtitle="Palavras, gênero e revisão com repetição espaçada (SM-2)." />
      <VocabularyClient
        words={words}
        sources={sources}
        aiConfigured={Boolean(activeAi)}
        now={new Date().toISOString()}
      />
    </>
  );
}
