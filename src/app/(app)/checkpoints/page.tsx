import { createClient, must } from "@/lib/queries";
import { resolveActiveAiConfig } from "@/lib/ai";
import { todayISO } from "@/lib/dates";
import type { Checkpoint, MockExam } from "@/lib/types";
import { PageHeader } from "@/components/layout-parts";
import { CheckpointsClient } from "./checkpoints-client";

export const metadata = { title: "Simulação TCF" };

export default async function CheckpointsPage() {
  const supabase = await createClient();
  const [checkpoints, exams, activeAi] = await Promise.all([
    supabase.from("checkpoints").select("*").order("date").then(must<Checkpoint[]>),
    supabase.from("mock_exams").select("*").order("date", { ascending: false }).then(must<MockExam[]>),
    resolveActiveAiConfig(),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="TCF Canada"
        title="Simulação e checkpoints"
        subtitle="Pratique nas sessões de Áudios (CO), Falar (EO) e Escrita (EE) ou acompanhe seus marcos e notas."
      />
      <CheckpointsClient
        checkpoints={checkpoints}
        exams={exams}
        today={todayISO()}
        aiConfigured={Boolean(activeAi)}
      />
    </>
  );
}

