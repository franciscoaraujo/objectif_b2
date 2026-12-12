"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  addAiStepToRoutine,
  clearStudyAiChat,
  deleteStudyAiPlan,
  deleteStudySource,
  toggleStudySource,
} from "@/app/actions";
import { Button, Dialog, IconButton } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Chip, EmptyState, SectionTitle, Surface } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import { SKILL_ICON, SKILL_LABEL, WEEKDAY_SHORT } from "@/lib/labels";
import { formatDuration } from "@/lib/dates";
import { extractPdfPagesInBrowser } from "@/lib/pdf-client";
import type { StudyAiMessage, StudyAiPlan, StudyAiPlanStep, StudyExercise, StudySource } from "@/lib/types";
import { AiGeneratingState, ExercisesStudio } from "./exercises-studio";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CHAT_SUGGESTIONS = [
  "Resuma os tópicos principais dos PDFs selecionados.",
  "Crie 5 questões estilo TCF Canada com gabarito comentado usando esse material.",
  "Liste o vocabulário e as expressões mais importantes deste conteúdo.",
];

export function MaterialIaClient({
  initialSources,
  initialPlans,
  initialMessages,
  initialExercises,
  aiConfigured,
}: {
  initialSources: StudySource[];
  initialPlans: StudyAiPlan[];
  initialMessages: StudyAiMessage[];
  initialExercises: StudyExercise[];
  aiConfigured: boolean;
}) {
  const [sources, setSources] = useState(initialSources);
  const [plans, setPlans] = useState(initialPlans);
  const [messages, setMessages] = useState(initialMessages);
  const [tab, setTab] = useState<"exercicios" | "plano" | "chat">("exercicios");

  // Upload
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [ocrStart, setOcrStart] = useState("");
  const [ocrEnd, setOcrEnd] = useState("");
  const [previewSource, setPreviewSource] = useState<StudySource | null>(null);

  // Plano IA
  const [goal, setGoal] = useState("");
  const [weeks, setWeeks] = useState("4");
  const [hoursPerWeek, setHoursPerWeek] = useState("10");
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Chat IA
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Adicionar à rotina
  const [routineStep, setRoutineStep] = useState<StudyAiPlanStep | null>(null);
  const [routineDay, setRoutineDay] = useState("1");
  const [routineFeedback, setRoutineFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedIds = sources.filter((s) => s.selected).map((s) => s.id);

  async function handleFileChange(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setUploadError("Apenas arquivos PDF são aceitos.");
      return;
    }
    if (file.size === 0 || file.size > 100 * 1024 * 1024) {
      setUploadError("O PDF deve ter até 100 MB.");
      return;
    }

    setUploading(true);
    setUploadStatus("Lendo arquivo PDF…");
    try {
      const result = await extractPdfPagesInBrowser(file, {
        pageStart: ocrStart ? Number(ocrStart) : undefined,
        pageEnd: ocrEnd ? Number(ocrEnd) : undefined,
        onProgress: (msg) => setUploadStatus(msg),
      });

      const totalChars = result.pages.join("").trim().length;
      if (totalChars < 20) {
        setUploadError("Não foi possível reconhecer texto suficiente nas páginas selecionadas.");
        return;
      }

      setUploadStatus("Salvando no portal…");
      const baseTitle = file.name.replace(/\.pdf$/i, "").slice(0, 120);
      const title = result.usedOcr && result.ocrRange
        ? `${baseTitle} (pág. ${result.ocrRange.start}–${result.ocrRange.end})`.slice(0, 140)
        : baseTitle;

      const res = await fetch("/api/material-ia/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          fileName: file.name.slice(0, 180),
          fileSize: file.size,
          totalPages: result.totalPages,
          pages: result.pages,
        }),
      });

      const data = (await res.json()) as { source?: StudySource; error?: string };
      if (!res.ok || !data.source) {
        setUploadError(data.error ?? "Não foi possível enviar o PDF.");
        return;
      }
      setSources((prev) => [data.source!, ...prev]);
      if (result.usedOcr && result.ocrRange && result.totalPages > result.ocrRange.end) {
        setRoutineFeedback(
          `OCR concluído (páginas ${result.ocrRange.start}–${result.ocrRange.end} de ${result.totalPages}). Para outras páginas, informe o intervalo abaixo do botão de upload.`,
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Falha ao processar ou enviar o arquivo.");
    } finally {
      setUploading(false);
      setUploadStatus(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function handleToggle(source: StudySource) {
    const next = !source.selected;
    setSources((prev) => prev.map((s) => (s.id === source.id ? { ...s, selected: next } : s)));
    startTransition(async () => {
      await toggleStudySource(source.id, next);
    });
  }

  async function handleGeneratePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!goal.trim() || selectedIds.length === 0) return;
    setPlanError(null);
    setGeneratingPlan(true);
    try {
      const res = await fetch("/api/material-ia/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: goal.trim(),
          weeks: Number(weeks) || 4,
          hoursPerWeek: Number(hoursPerWeek) || 10,
          sourceIds: selectedIds,
        }),
      });
      const data = (await res.json()) as { plan?: StudyAiPlan; error?: string };
      if (!res.ok || !data.plan) {
        setPlanError(data.error ?? "Não foi possível gerar o plano.");
        return;
      }
      setPlans((prev) => [data.plan!, ...prev]);
      setGoal("");
    } catch {
      setPlanError("Erro de rede ao gerar o plano.");
    } finally {
      setGeneratingPlan(false);
    }
  }

  async function submitQuestion(text: string) {
    const clean = text.trim();
    if (!clean || selectedIds.length === 0 || asking) return;
    setChatError(null);
    setAsking(true);
    try {
      const res = await fetch("/api/material-ia/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: clean, sourceIds: selectedIds }),
      });
      const data = (await res.json()) as { messages?: StudyAiMessage[]; error?: string };
      if (!res.ok || !data.messages) {
        setChatError(data.error ?? "Não foi possível obter resposta.");
        return;
      }
      setMessages((prev) => [...prev, ...data.messages!]);
      setQuestion("");
    } catch {
      setChatError("Erro de rede ao consultar a IA.");
    } finally {
      setAsking(false);
    }
  }

  function confirmAddRoutine() {
    if (!routineStep) return;
    startTransition(async () => {
      const res = await addAiStepToRoutine({
        weekday: Number(routineDay),
        skill: routineStep.skill,
        duration_min: routineStep.duration_min,
        description: `${routineStep.topic}${routineStep.source_ref ? ` (${routineStep.source_ref})` : ""}`.slice(0, 160),
      });
      setRoutineFeedback(res?.ok ? "Bloco adicionado à rotina semanal." : (res?.message ?? "Erro ao adicionar."));
      if (res?.ok) setRoutineStep(null);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      {/* ───────── Painel esquerdo: Fontes PDF ───────── */}
      <aside className="flex flex-col gap-4">
        <Surface tone="low" className="ring-1 ring-outline-variant/60">
          <SectionTitle
            action={
              <span className="type-label-medium text-on-surface-variant tabular">
                {selectedIds.length}/{sources.length} ativas
              </span>
            }
          >
            Fontes (PDF)
          </SectionTitle>

          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => void handleFileChange(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed border-outline bg-surface-container-lowest px-4 py-5 text-center transition-colors hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon name={uploading ? "hourglass_top" : "upload_file"} size={28} className="text-primary" />
            <span className="type-title-small">{uploading ? (uploadStatus ?? "Processando PDF…") : "Enviar arquivo PDF"}</span>
            <span className="text-on-surface-variant type-body-small">Até 100 MB · texto ou PDF escaneado (OCR automático)</span>
          </button>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="type-label-small text-on-surface-variant">OCR pág. inicial</span>
              <input
                type="number"
                min={1}
                placeholder="1"
                value={ocrStart}
                onChange={(e) => setOcrStart(e.target.value)}
                className="h-8 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 type-body-small tabular outline-none focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="type-label-small text-on-surface-variant">OCR pág. final</span>
              <input
                type="number"
                min={1}
                placeholder="20"
                value={ocrEnd}
                onChange={(e) => setOcrEnd(e.target.value)}
                className="h-8 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 type-body-small tabular outline-none focus:border-primary"
              />
            </label>
          </div>

          {uploadError && (
            <p role="alert" className="mt-3 rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-small">
              {uploadError}
            </p>
          )}

          {sources.length === 0 ? (
            <p className="mt-4 text-center text-on-surface-variant type-body-small">
              Nenhum PDF enviado ainda. Envie gramáticas, listas de exercícios ou apostilas do TCF.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {sources.map((s) => (
                <li
                  key={s.id}
                  className={`flex items-start gap-2 rounded-xl p-2.5 transition-colors ${
                    s.selected ? "bg-surface-container-lowest ring-1 ring-primary/30" : "bg-surface-container/60 opacity-75"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggle(s)}
                    aria-pressed={s.selected}
                    aria-label={s.selected ? `Desmarcar ${s.title}` : `Selecionar ${s.title}`}
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-surface-container-high ${
                      s.selected ? "text-primary" : "text-on-surface-variant"
                    }`}
                  >
                    <Icon name={s.selected ? "check_box" : "check_box_outline_blank"} fill={s.selected} size={20} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate type-title-small" title={s.title}>
                      {s.title}
                    </p>
                    <p className="text-on-surface-variant type-body-small tabular">
                      {s.page_count} pág. · {formatBytes(s.file_size)}
                    </p>
                  </div>
                  <IconButton icon="visibility" label="Ver texto extraído" onClick={() => setPreviewSource(s)} />
                  <ConfirmDelete
                    action={async (id) => {
                      const r = await deleteStudySource(id);
                      if (r?.ok) setSources((prev) => prev.filter((item) => item.id !== id));
                      return r;
                    }}
                    id={s.id}
                    title="Remover fonte?"
                    description={`“${s.title}” será excluída das suas referências.`}
                  />
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </aside>

      {/* ───────── Painel principal: Estúdio IA ───────── */}
      <section className="flex min-w-0 flex-col gap-4">
        {!aiConfigured && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-2xl bg-[#ffddb8] px-4 py-3 text-[#5a3200] type-body-medium"
          >
            <Icon name="key" size={20} className="mt-0.5 shrink-0" />
            <div>
              <p className="type-title-small">Nenhuma IA configurada</p>
              <p className="type-body-small">
                Você já pode enviar e ler os PDFs à esquerda. Para gerar planos e responder perguntas com IA,{" "}
                <Link href="/configuracoes-ia" className="font-semibold underline">
                  configure um provedor de IA
                </Link>{" "}
                (Gemini, OpenAI, Claude ou compatível).
              </p>
            </div>
          </div>
        )}

        {routineFeedback && (
          <div className="flex items-center justify-between rounded-xl bg-secondary-container px-4 py-2.5 text-on-secondary-container type-body-medium">
            <span>{routineFeedback}</span>
            <button type="button" onClick={() => setRoutineFeedback(null)} className="type-label-large underline">
              Fechar
            </button>
          </div>
        )}

        {/* Abas */}
        <div role="tablist" aria-label="Estúdio de IA" className="flex overflow-x-auto border-b border-outline-variant">
          {(
            [
              ["exercicios", "Exercícios", "quiz"],
              ["plano", "Plano de estudo", "event_note"],
              ["chat", "Perguntar às fontes", "forum"],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`relative flex h-12 shrink-0 items-center justify-center gap-2 px-4 type-title-small sm:px-6 ${
                tab === id ? "text-primary" : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              <Icon name={icon} size={18} />
              {label}
              {tab === id && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-t bg-primary" />}
            </button>
          ))}
        </div>

        {tab === "exercicios" ? (
          <ExercisesStudio
            initialExercises={initialExercises}
            selectedIds={selectedIds}
            onNotify={(msg) => setRoutineFeedback(msg)}
          />
        ) : tab === "plano" ? (
          <div className="flex flex-col gap-6">
            <form
              onSubmit={handleGeneratePlan}
              className="flex flex-col gap-4 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60 md:p-5"
            >
              <div>
                <h2 className="type-title-medium">Criar plano baseado nos PDFs selecionados</h2>
                <p className="text-on-surface-variant type-body-small">
                  {selectedIds.length === 0
                    ? "Marque ao menos 1 PDF na lista de fontes para gerar um plano."
                    : `Usando ${selectedIds.length} ${selectedIds.length === 1 ? "fonte selecionada" : "fontes selecionadas"} como referência.`}
                </p>
              </div>

              <label className="flex flex-col gap-1">
                <span className="type-label-medium text-on-surface-variant">Objetivo ou foco do plano</span>
                <textarea
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  rows={2}
                  required
                  maxLength={400}
                  placeholder="Ex.: Dominar passé composé x imparfait e conectivos argumentativos para a escrita B2"
                  className="w-full rounded-xl border border-outline bg-transparent px-3 py-2 type-body-medium outline-none focus:border-primary"
                />
              </label>

              <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                <label className="flex flex-col gap-1">
                  <span className="type-label-medium text-on-surface-variant">Semanas</span>
                  <input
                    type="number"
                    min={1}
                    max={26}
                    value={weeks}
                    onChange={(e) => setWeeks(e.target.value)}
                    className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular outline-none focus:border-primary"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="type-label-medium text-on-surface-variant">Horas / semana</span>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={hoursPerWeek}
                    onChange={(e) => setHoursPerWeek(e.target.value)}
                    className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular outline-none focus:border-primary"
                  />
                </label>
              </div>

              {planError && (
                <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
                  {planError}
                </p>
              )}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  icon="auto_awesome"
                  disabled={generatingPlan || selectedIds.length === 0 || !goal.trim()}
                >
                  {generatingPlan ? "Gerando plano…" : "Gerar plano com IA"}
                </Button>
              </div>
            </form>

            {generatingPlan && (
              <AiGeneratingState
                title="Montando seu plano de estudos…"
                subtitle="Distribuindo os tópicos dos PDFs por habilidade do TCF Canada."
              />
            )}

            {!generatingPlan && plans.length === 0 ? (
              <EmptyState
                icon="auto_awesome"
                title="Nenhum plano gerado ainda"
                description="Envie um PDF de gramática, exercícios ou método e peça para a IA montar seu roteiro."
              />
            ) : (
              <div className="flex flex-col gap-4">
                {plans.map((p) => (
                  <PlanCard
                    key={p.id}
                    plan={p}
                    onDelete={async (id) => {
                      const r = await deleteStudyAiPlan(id);
                      if (r?.ok) setPlans((prev) => prev.filter((item) => item.id !== id));
                      return r;
                    }}
                    onSendToRoutine={(step) => setRoutineStep(step)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-on-surface-variant type-body-small">
                {selectedIds.length === 0
                  ? "Selecione ao menos um PDF para perguntar."
                  : `Consultando ${selectedIds.length} ${selectedIds.length === 1 ? "fonte" : "fontes"}.`}
              </p>
              {messages.length > 0 && (
                <Button
                  variant="text"
                  icon="delete_sweep"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await clearStudyAiChat();
                      if (r?.ok) setMessages([]);
                    })
                  }
                >
                  Limpar conversa
                </Button>
              )}
            </div>

            {messages.length === 0 ? (
              <Surface tone="low" className="flex flex-col items-center gap-3 py-8 text-center">
                <Icon name="menu_book" size={36} className="text-primary" />
                <p className="type-title-medium">Converse com seus materiais</p>
                <p className="max-w-md text-on-surface-variant type-body-medium">
                  Peça resumos, explicações de regras, listas de vocabulário ou simulados baseados nos PDFs marcados.
                </p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {CHAT_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={selectedIds.length === 0 || asking}
                      onClick={() => void submitQuestion(s)}
                      className="rounded-full border border-outline-variant bg-surface-container-lowest px-3 py-1.5 type-label-medium hover:bg-surface-container disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </Surface>
            ) : (
              <ul className="flex flex-col gap-3">
                {messages.map((m) => (
                  <li
                    key={m.id}
                    className={`rounded-2xl p-4 ${
                      m.role === "user"
                        ? "ml-auto max-w-[85%] bg-primary-container text-on-primary-container"
                        : "bg-surface-container-lowest ring-1 ring-outline-variant/60"
                    }`}
                  >
                    <p className="mb-1 type-label-small opacity-70">
                      {m.role === "user" ? "Você" : "Tutor IA"}
                      {m.source_titles.length > 0 && ` · ${m.source_titles.join(", ")}`}
                    </p>
                    <p className="whitespace-pre-wrap type-body-medium">{m.content}</p>
                  </li>
                ))}
              </ul>
            )}

            {chatError && (
              <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
                {chatError}
              </p>
            )}

            {asking && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-3 rounded-2xl bg-surface-container-lowest p-4 ring-1 ring-primary/30"
              >
                <md-circular-progress indeterminate style={{ ["--md-circular-progress-size" as string]: "22px" }} />
                <span className="text-on-surface-variant type-body-medium">
                  Consultando os PDFs selecionados e escrevendo resposta…
                </span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuestion(question);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Pergunte algo sobre os PDFs selecionados…"
                disabled={asking}
                className="h-12 flex-1 rounded-full border border-outline bg-surface-container-lowest px-4 type-body-medium outline-none focus:border-primary"
              />
              <Button type="submit" icon="send" disabled={asking || selectedIds.length === 0 || !question.trim()}>
                {asking ? "Enviando…" : "Enviar"}
              </Button>
            </form>
          </div>
        )}
      </section>

      {/* Prévia do texto extraído */}
      <Dialog
        open={previewSource !== null}
        onClose={() => setPreviewSource(null)}
        title={previewSource?.title ?? "Texto extraído"}
      >
        {previewSource && (
          <div className="flex flex-col gap-3">
            <p className="text-on-surface-variant type-body-small">
              {previewSource.file_name} · {previewSource.page_count} páginas
            </p>
            <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-surface-container p-3 type-body-small">
              {previewSource.extracted_text.slice(0, 12000)}
              {previewSource.extracted_text.length > 12000 ? "\n\n[… prévia limitada aos primeiros 12.000 caracteres …]" : ""}
            </pre>
            <div className="flex justify-end">
              <Button variant="text" onClick={() => setPreviewSource(null)}>
                Fechar
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Enviar etapa para a rotina */}
      <Dialog
        open={routineStep !== null}
        onClose={() => setRoutineStep(null)}
        title="Adicionar etapa à rotina"
      >
        {routineStep && (
          <div className="flex flex-col gap-4">
            <p className="type-body-medium">
              <strong>{SKILL_LABEL[routineStep.skill]}</strong> · {formatDuration(routineStep.duration_min)} —{" "}
              {routineStep.topic}
            </p>
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Dia da semana</span>
              <select
                value={routineDay}
                onChange={(e) => setRoutineDay(e.target.value)}
                className="h-11 rounded-xl border border-outline bg-surface-container-lowest px-3 type-body-medium"
              >
                {WEEKDAY_SHORT.map((d, i) => (
                  <option key={d} value={String(i + 1)}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="text" onClick={() => setRoutineStep(null)}>
                Cancelar
              </Button>
              <Button disabled={pending} onClick={confirmAddRoutine}>
                {pending ? "Adicionando…" : "Adicionar"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function PlanCard({
  plan,
  onDelete,
  onSendToRoutine,
}: {
  plan: StudyAiPlan;
  onDelete: (id: string) => Promise<{ ok: boolean; message?: string } | null>;
  onSendToRoutine: (step: StudyAiPlanStep) => void;
}) {
  const data = plan.plan_json;
  return (
    <article className="overflow-hidden rounded-[24px] bg-surface-container-lowest p-5 ring-1 ring-outline-variant/60">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="type-title-large">{plan.title}</h3>
          <p className="mt-1 text-on-surface-variant type-body-medium">{data.summary}</p>
        </div>
        <ConfirmDelete
          action={onDelete}
          id={plan.id}
          title="Excluir plano gerado?"
          description="Este plano será removido do seu histórico."
        />
      </div>

      {data.key_topics?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {data.key_topics.map((t) => (
            <Chip key={t}>{t}</Chip>
          ))}
        </div>
      )}

      <ul className="mt-4 divide-y divide-outline-variant/60 overflow-hidden rounded-xl bg-surface-container-low">
        {(data.steps ?? []).map((step, idx) => (
          <li key={`${step.topic}-${idx}`} className="flex flex-wrap items-start gap-3 px-4 py-3">
            <Icon name={SKILL_ICON[step.skill] ?? "menu_book"} className="mt-0.5 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="primary">{step.week_label}</Chip>
                <span className="type-title-small">{step.topic}</span>
                <span className="text-on-surface-variant type-label-medium tabular">
                  {SKILL_LABEL[step.skill]} · {formatDuration(step.duration_min)}
                </span>
              </div>
              <p className="mt-1 type-body-medium">{step.activity}</p>
              {step.source_ref && (
                <p className="mt-0.5 text-on-surface-variant type-body-small">Fonte: {step.source_ref}</p>
              )}
            </div>
            <Button variant="text" icon="calendar_add_on" onClick={() => onSendToRoutine(step)}>
              Rotina
            </Button>
          </li>
        ))}
      </ul>

      {data.tcf_tips?.length > 0 && (
        <div className="mt-4 rounded-xl bg-surface-container p-3">
          <p className="type-label-large text-primary">Dicas para o TCF Canada</p>
          <ul className="mt-1 list-disc pl-5 type-body-small text-on-surface-variant">
            {data.tcf_tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
