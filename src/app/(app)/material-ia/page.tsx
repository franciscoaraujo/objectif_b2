import Link from "next/link";
import { createClient, must } from "@/lib/queries";
import { resolveActiveAiConfig } from "@/lib/ai";
import type { StudyAiMessage, StudyAiPlan, StudyExercise, StudySource } from "@/lib/types";
import { PageHeader } from "@/components/layout-parts";
import { Button } from "@/components/ui";
import { MaterialIaClient } from "./material-ia-client";

export const metadata = { title: "Material IA" };

export default async function MaterialIaPage() {
  const supabase = await createClient();
  const [sources, plans, messages, exercises, activeAi] = await Promise.all([
    supabase
      .from("study_sources")
      .select("id,title,file_name,file_size,page_count,extracted_text,selected,created_at")
      .order("created_at", { ascending: false })
      .then(must<StudySource[]>),
    supabase
      .from("study_ai_plans")
      .select("id,title,goal,source_ids,plan_json,created_at")
      .order("created_at", { ascending: false })
      .then(must<StudyAiPlan[]>),
    supabase
      .from("study_ai_messages")
      .select("id,role,content,source_titles,created_at")
      .order("created_at", { ascending: true })
      .limit(50)
      .then(must<StudyAiMessage[]>),
    supabase
      .from("study_exercises")
      .select("id,title,mode,level,skill,source_ids,page_range,content_json,submission_json,score,completed_at,created_at")
      .order("created_at", { ascending: false })
      .limit(30)
      .then(must<StudyExercise[]>),
    resolveActiveAiConfig(),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Estúdio com IA"
        title="Material de estudo (PDF)"
        subtitle={
          activeAi
            ? `Usando ${activeAi.label} (${activeAi.model}).`
            : "Envie seus PDFs de francês e gere planos de estudo ou tire dúvidas usando os arquivos como referência."
        }
        actions={
          <Link href="/configuracoes-ia">
            <Button variant="outlined" icon="psychology">
              Configurar IAs
            </Button>
          </Link>
        }
      />
      <MaterialIaClient
        initialSources={sources}
        initialPlans={plans}
        initialMessages={messages}
        initialExercises={exercises}
        aiConfigured={Boolean(activeAi)}
      />
    </>
  );
}
