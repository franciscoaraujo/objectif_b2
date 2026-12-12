"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deleteStudyExercise,
  logPracticeSession,
  quickAddErrorFromAi,
  quickAddVocabFromAi,
  saveEoNotes,
  saveQcmAttempt,
} from "@/app/actions";
import { Button } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Chip, EmptyState, Skeleton } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import { ERROR_CATEGORY_LABEL, GENDER_ARTICLE, SKILL_LABEL } from "@/lib/labels";
import { speakFrench, stopFrenchAudio } from "@/lib/tts-client";
import type {
  CefrLevel,
  CoContent,
  EeContent,
  EeEvaluation,
  EoContent,
  ExerciseMode,
  QcmContent,
  QcmQuestion,
  QcmSubmission,
  Skill,
  StudyExercise,
  WordGender,
} from "@/lib/types";

export function AiGeneratingState({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="overflow-hidden rounded-[24px] bg-surface-container-lowest p-5 ring-1 ring-primary/30"
    >
      <div className="flex items-center gap-3">
        <md-circular-progress indeterminate style={{ ["--md-circular-progress-size" as string]: "28px" }} />
        <div className="min-w-0 flex-1">
          <p className="type-title-small text-primary">{title}</p>
          <p className="text-on-surface-variant type-body-small">{subtitle}</p>
        </div>
      </div>
      <div className="mt-4">
        <md-linear-progress indeterminate style={{ width: "100%" }} />
      </div>
      <div className="mt-4 flex flex-col gap-2.5">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-5/6" />
      </div>
    </div>
  );
}

const MODE_LABEL: Record<ExerciseMode, string> = {
  qcm: "QCM (Leitura / Gramática)",
  co: "Compreensão Oral (Áudio)",
  ee: "Expressão Escrita (EE)",
  eo: "Expressão Oral (EO)",
};

const MODE_ICON: Record<ExerciseMode, string> = {
  qcm: "quiz",
  co: "headphones",
  ee: "edit_note",
  eo: "record_voice_over",
};

export function ExercisesStudio({
  initialExercises,
  selectedIds,
  onNotify,
}: {
  initialExercises: StudyExercise[];
  selectedIds: string[];
  onNotify: (msg: string) => void;
}) {
  const [exercises, setExercises] = useState(initialExercises);
  const [activeId, setActiveId] = useState<string | null>(initialExercises[0]?.id ?? null);

  // Gerador
  const [mode, setMode] = useState<ExerciseMode>("qcm");
  const [level, setLevel] = useState<CefrLevel>("A2");
  const [skill, setSkill] = useState<Skill>("grammaire");
  const [count, setCount] = useState("5");
  const [tache, setTache] = useState<"1" | "2" | "3">("2");
  const [pageStart, setPageStart] = useState("");
  const [pageEnd, setPageEnd] = useState("");
  const [focus, setFocus] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const active = exercises.find((e) => e.id === activeId) ?? null;

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setGenError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/material-ia/exercises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          level,
          skill,
          count: Number(count) || 5,
          tache: Number(tache),
          focus: focus.trim() || undefined,
          pageStart: pageStart ? Number(pageStart) : undefined,
          pageEnd: pageEnd ? Number(pageEnd) : undefined,
          sourceIds: selectedIds,
        }),
      });
      const data = (await res.json()) as { exercise?: StudyExercise; error?: string };
      if (!res.ok || !data.exercise) {
        setGenError(data.error ?? "Não foi possível gerar o exercício.");
        return;
      }
      setExercises((prev) => [data.exercise!, ...prev]);
      setActiveId(data.exercise.id);
      setFocus("");
    } catch {
      setGenError("Erro de rede ao gerar exercício.");
    } finally {
      setGenerating(false);
    }
  }

  function updateExerciseInList(updated: StudyExercise) {
    setExercises((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Gerador */}
      <form
        onSubmit={handleGenerate}
        className="flex flex-col gap-4 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60 md:p-5"
      >
        <div>
          <h2 className="type-title-medium">Gerar exercícios e atividades com IA</h2>
          <p className="text-on-surface-variant type-body-small">
            {selectedIds.length === 0
              ? "Marque ao menos 1 PDF na lista de fontes para gerar atividades."
              : `Baseado em ${selectedIds.length} ${selectedIds.length === 1 ? "PDF selecionado" : "PDFs selecionados"}.`}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="type-label-medium text-on-surface-variant">Tipo de atividade</span>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as ExerciseMode)}
              className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium outline-none focus:border-primary"
            >
              {(Object.keys(MODE_LABEL) as ExerciseMode[]).map((m) => (
                <option key={m} value={m}>
                  {MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="type-label-medium text-on-surface-variant">Nível</span>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as CefrLevel)}
              className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium outline-none focus:border-primary"
            >
              {(["A1", "A2", "B1", "B2"] as CefrLevel[]).map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>

          {mode === "qcm" ? (
            <>
              <label className="flex flex-col gap-1">
                <span className="type-label-medium text-on-surface-variant">Habilidade</span>
                <select
                  value={skill}
                  onChange={(e) => setSkill(e.target.value as Skill)}
                  className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium outline-none focus:border-primary"
                >
                  {(["grammaire", "vocabulaire", "CE"] as Skill[]).map((s) => (
                    <option key={s} value={s}>
                      {SKILL_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="type-label-medium text-on-surface-variant">Questões</span>
                <input
                  type="number"
                  min={3}
                  max={10}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular outline-none focus:border-primary"
                />
              </label>
            </>
          ) : mode === "co" ? (
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Questões sobre o áudio</span>
              <input
                type="number"
                min={3}
                max={8}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular outline-none focus:border-primary"
              />
            </label>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Tarefa do TCF</span>
              <select
                value={tache}
                onChange={(e) => setTache(e.target.value as "1" | "2" | "3")}
                className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium outline-none focus:border-primary"
              >
                <option value="1">Tâche 1</option>
                <option value="2">Tâche 2</option>
                <option value="3">Tâche 3</option>
              </select>
            </label>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-[120px_120px_1fr]">
          <label className="flex flex-col gap-1">
            <span className="type-label-medium text-on-surface-variant">Pág. inicial</span>
            <input
              type="number"
              min={1}
              placeholder="Opcional"
              value={pageStart}
              onChange={(e) => setPageStart(e.target.value)}
              className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular outline-none focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-label-medium text-on-surface-variant">Pág. final</span>
            <input
              type="number"
              min={1}
              placeholder="Opcional"
              value={pageEnd}
              onChange={(e) => setPageEnd(e.target.value)}
              className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular outline-none focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="type-label-medium text-on-surface-variant">Tema / capítulo (opcional)</span>
            <input
              type="text"
              maxLength={300}
              placeholder="Ex.: passé composé com être, pronomes y e en, reclamação formal…"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium outline-none focus:border-primary"
            />
          </label>
        </div>

        {genError && (
          <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
            {genError}
          </p>
        )}

        <div className="flex justify-end">
          <Button type="submit" icon="bolt" disabled={generating || selectedIds.length === 0}>
            {generating ? "Gerando atividade…" : "Gerar atividade"}
          </Button>
        </div>
      </form>

      {generating && (
        <AiGeneratingState
          title={`Gerando ${MODE_LABEL[mode]} (${level})…`}
          subtitle="A IA está analisando os trechos dos PDFs selecionados e montando a atividade."
        />
      )}

      {/* Lista de atividades geradas + Executor */}
      {!generating && exercises.length === 0 ? (
        <EmptyState
          icon="quiz"
          title="Nenhuma atividade gerada ainda"
          description="Escolha um tipo de atividade acima e gere questões, áudios ou redações a partir dos seus PDFs."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {exercises.map((ex) => {
              const selected = ex.id === active?.id;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setActiveId(ex.id)}
                  className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 type-label-large transition-colors ${
                    selected
                      ? "bg-primary text-on-primary"
                      : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                  }`}
                >
                  <Icon name={MODE_ICON[ex.mode]} size={16} />
                  <span className="max-w-52 truncate">{ex.title}</span>
                  {ex.completed_at && <Icon name="check_circle" size={14} />}
                </button>
              );
            })}
          </div>

          {active && (
            <ExerciseRunner
              key={active.id}
              exercise={active}
              onUpdated={updateExerciseInList}
              onDelete={async (id) => {
                const r = await deleteStudyExercise(id);
                if (r?.ok) {
                  const next = exercises.filter((item) => item.id !== id);
                  setExercises(next);
                  if (activeId === id) setActiveId(next[0]?.id ?? null);
                }
                return r;
              }}
              onNotify={onNotify}
            />
          )}
        </div>
      )}
    </div>
  );
}

function ExerciseRunner({
  exercise,
  onUpdated,
  onDelete,
  onNotify,
}: {
  exercise: StudyExercise;
  onUpdated: (ex: StudyExercise) => void;
  onDelete: (id: string) => Promise<{ ok: boolean; message?: string } | null>;
  onNotify: (msg: string) => void;
}) {
  const [pending, startTransition] = useTransition();

  function logSession(defaultMin: number) {
    startTransition(async () => {
      const res = await logPracticeSession({
        skill: exercise.skill,
        duration_min: defaultMin,
        notes: `Prática IA: ${exercise.title}`,
      });
      onNotify(res?.message ?? "Sessão registrada.");
    });
  }

  return (
    <article className="rounded-[24px] bg-surface-container-lowest p-5 ring-1 ring-outline-variant/60">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-outline-variant/60 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="primary">{exercise.level}</Chip>
            <Chip>{MODE_LABEL[exercise.mode]}</Chip>
            {exercise.page_range && <Chip>pág. {exercise.page_range}</Chip>}
          </div>
          <h3 className="mt-2 type-title-large">{exercise.title}</h3>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="text" icon="timer" disabled={pending} onClick={() => logSession(exercise.mode === "ee" ? 30 : 15)}>
            Registrar sessão
          </Button>
          <ConfirmDelete
            action={onDelete}
            id={exercise.id}
            title="Excluir atividade?"
            description="Esta atividade e suas respostas serão removidas."
          />
        </div>
      </div>

      {exercise.mode === "qcm" && (
        <QcmRunner
          exercise={exercise}
          content={exercise.content_json as QcmContent}
          onUpdated={onUpdated}
          onNotify={onNotify}
        />
      )}
      {exercise.mode === "co" && (
        <CoRunner
          exercise={exercise}
          content={exercise.content_json as CoContent}
          onUpdated={onUpdated}
          onNotify={onNotify}
        />
      )}
      {exercise.mode === "ee" && (
        <EeRunner
          exercise={exercise}
          content={exercise.content_json as EeContent}
          onUpdated={onUpdated}
          onNotify={onNotify}
        />
      )}
      {exercise.mode === "eo" && (
        <EoRunner
          exercise={exercise}
          content={exercise.content_json as EoContent}
          onNotify={onNotify}
        />
      )}
    </article>
  );
}

/* ───────── QCM / CO Audio Player + Questões ───────── */
function CoRunner({
  exercise,
  content,
  onUpdated,
  onNotify,
}: {
  exercise: StudyExercise;
  content: CoContent;
  onUpdated: (ex: StudyExercise) => void;
  onNotify: (msg: string) => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [rate, setRate] = useState<0.85 | 1>(1);
  const [showTranscript, setShowTranscript] = useState(Boolean(exercise.completed_at));

  useEffect(() => {
    return () => stopFrenchAudio();
  }, []);

  function playAudio() {
    setSpeaking(true);
    speakFrench(content.audio_script, { rate, onEnd: () => setSpeaking(false) });
  }

  function stopAudio() {
    stopFrenchAudio();
    setSpeaking(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-2xl bg-surface-container p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="type-label-medium text-on-surface-variant">Áudio em francês</p>
            <p className="type-title-medium">{content.audio_title}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRate(rate === 1 ? 0.85 : 1)}
              className="h-9 rounded-full border border-outline-variant bg-surface-container-lowest px-3 type-label-medium tabular"
            >
              {rate}x
            </button>
            {speaking ? (
              <Button variant="tonal" icon="stop" onClick={stopAudio}>
                Parar
              </Button>
            ) : (
              <Button icon="play_arrow" onClick={playAudio}>
                Ouvir áudio
              </Button>
            )}
            <Button variant="text" icon="subtitles" onClick={() => setShowTranscript((v) => !v)}>
              {showTranscript ? "Ocultar texto" : "Ver transcrição"}
            </Button>
          </div>
        </div>
        {showTranscript && (
          <p className="mt-3 border-t border-outline-variant pt-3 whitespace-pre-wrap type-body-medium">
            {content.audio_script}
          </p>
        )}
      </div>

      <QcmRunner
        exercise={exercise}
        content={{ instructions: content.instructions, questions: content.questions, vocabulary: content.vocabulary }}
        onUpdated={onUpdated}
        onNotify={onNotify}
      />
    </div>
  );
}

function QcmRunner({
  exercise,
  content,
  onUpdated,
  onNotify,
}: {
  exercise: StudyExercise;
  content: QcmContent;
  onUpdated: (ex: StudyExercise) => void;
  onNotify: (msg: string) => void;
}) {
  const prevSub = exercise.submission_json as QcmSubmission | null;
  const [answers, setAnswers] = useState<number[]>(
    prevSub?.answers ?? Array(content.questions.length).fill(-1),
  );
  const [checked, setChecked] = useState(Boolean(prevSub));
  const [pending, startTransition] = useTransition();

  const correctCount = content.questions.reduce(
    (sum, q, i) => sum + (answers[i] === q.correct_index ? 1 : 0),
    0,
  );

  function handleCheck() {
    setChecked(true);
    startTransition(async () => {
      await saveQcmAttempt(exercise.id, answers, correctCount, content.questions.length);
      onUpdated({
        ...exercise,
        submission_json: { answers, correct_count: correctCount, total: content.questions.length },
        completed_at: new Date().toISOString(),
      });
    });
  }

  function sendError(q: QcmQuestion, chosenIdx: number) {
    startTransition(async () => {
      const res = await quickAddErrorFromAi({
        category: exercise.skill === "vocabulaire" ? "vocabulario" : exercise.mode === "co" ? "compreensao" : "gramatica",
        wrong: chosenIdx >= 0 ? `${q.question} -> ${q.options[chosenIdx]}` : q.question,
        correct: q.options[q.correct_index] ?? "",
        explanation: q.explanation,
      });
      onNotify(res?.message ?? "Erro salvo.");
    });
  }

  function saveVocab(v: { word: string; gender: WordGender; translation: string; example?: string }) {
    startTransition(async () => {
      const res = await quickAddVocabFromAi(v);
      onNotify(res?.message ?? "Palavra salva.");
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-on-surface-variant type-body-medium">{content.instructions}</p>

      {checked && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-secondary-container px-4 py-3 text-on-secondary-container">
          <p className="type-title-medium tabular">
            Resultado: {correctCount} de {content.questions.length} acertos (
            {Math.round((correctCount / Math.max(1, content.questions.length)) * 100)}%)
          </p>
          <Button
            variant="text"
            onClick={() => {
              setAnswers(Array(content.questions.length).fill(-1));
              setChecked(false);
            }}
          >
            Refazer
          </Button>
        </div>
      )}

      <ol className="flex flex-col gap-4">
        {content.questions.map((q, qi) => {
          const chosen = answers[qi] ?? -1;
          const isRight = chosen === q.correct_index;
          return (
            <li key={q.id} className="rounded-2xl bg-surface-container-low p-4">
              {q.passage && (
                <p className="mb-2 rounded-xl bg-surface-container-lowest p-3 type-body-medium italic">
                  {q.passage}
                </p>
              )}
              <p className="type-title-small">
                {qi + 1}. {q.question}
              </p>
              <div className="mt-3 grid gap-2">
                {q.options.map((opt, oi) => {
                  const selected = chosen === oi;
                  const rightOption = oi === q.correct_index;
                  let cls = "border-outline-variant bg-surface-container-lowest hover:bg-surface-container";
                  if (checked) {
                    if (rightOption) cls = "border-[#2e7d32] bg-[#d7ecd3] text-[#0f3a14]";
                    else if (selected) cls = "border-error bg-error-container text-on-error-container";
                  } else if (selected) {
                    cls = "border-primary bg-primary-container text-on-primary-container";
                  }
                  return (
                    <button
                      key={`${q.id}-${oi}`}
                      type="button"
                      disabled={checked}
                      onClick={() => setAnswers((prev) => prev.map((v, idx) => (idx === qi ? oi : v)))}
                      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left type-body-medium transition-colors ${cls}`}
                    >
                      <span className="type-label-large">{String.fromCharCode(65 + oi)})</span>
                      <span className="flex-1">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {checked && (
                <div className="mt-3 border-t border-outline-variant pt-3">
                  <p className="type-body-small">
                    <strong>{isRight ? "Correto." : "Atenção."}</strong> {q.explanation}
                  </p>
                  {!isRight && (
                    <div className="mt-2">
                      <Button variant="text" icon="bookmark_add" disabled={pending} onClick={() => sendError(q, chosen)}>
                        Enviar para Caderno de erros
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!checked && (
        <div className="flex justify-end">
          <Button icon="check" disabled={pending || answers.some((a) => a === -1)} onClick={handleCheck}>
            Corrigir respostas
          </Button>
        </div>
      )}

      {content.vocabulary && content.vocabulary.length > 0 && (
        <div className="rounded-2xl bg-surface-container-low p-4">
          <p className="mb-2 type-title-small">Vocabulário-chave desta atividade</p>
          <ul className="flex flex-col gap-2">
            {content.vocabulary.map((v) => (
              <li key={v.word} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-container-lowest px-3 py-2">
                <div>
                  <span className="type-title-small">
                    {GENDER_ARTICLE[v.gender] ? `${GENDER_ARTICLE[v.gender]} ` : ""}
                    {v.word}
                  </span>
                  <span className="text-on-surface-variant type-body-small"> — {v.translation}</span>
                </div>
                <Button variant="text" icon="add" disabled={pending} onClick={() => saveVocab(v)}>
                  Salvar no SM-2
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ───────── Oficina de Escrita (EE) ───────── */
function EeRunner({
  exercise,
  content,
  onUpdated,
  onNotify,
}: {
  exercise: StudyExercise;
  content: EeContent;
  onUpdated: (ex: StudyExercise) => void;
  onNotify: (msg: string) => void;
}) {
  const prevEval = exercise.submission_json as EeEvaluation | null;
  const [text, setText] = useState(prevEval?.text ?? "");
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const inRange = words >= content.min_words && words <= content.max_words;

  async function handleEvaluate(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 20) return;
    setEvalError(null);
    setEvaluating(true);
    try {
      const res = await fetch(`/api/material-ia/exercises/${exercise.id}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as { exercise?: StudyExercise; error?: string };
      if (!res.ok || !data.exercise) {
        setEvalError(data.error ?? "Não foi possível corrigir a redação.");
        return;
      }
      onUpdated(data.exercise);
    } catch {
      setEvalError("Erro de rede ao corrigir redação.");
    } finally {
      setEvaluating(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-2xl bg-surface-container-low p-4">
        <p className="type-label-large text-primary">Tâche {content.tache} · {content.min_words}–{content.max_words} palavras</p>
        <p className="mt-2 type-body-large">{content.prompt_fr}</p>
        <p className="mt-2 text-on-surface-variant type-body-small">{content.instructions_pt}</p>
        {content.useful_expressions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {content.useful_expressions.map((exp) => (
              <Chip key={exp}>{exp}</Chip>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handleEvaluate} className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="type-label-medium text-on-surface-variant">Seu texto em francês</span>
          <span className={`type-label-large tabular ${inRange ? "text-[#0f3a14]" : "text-on-surface-variant"}`}>
            {words} palavras (meta: {content.min_words}–{content.max_words})
          </span>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={9}
          placeholder="Écrivez votre texte en français ici…"
          className="w-full rounded-2xl border border-outline bg-surface-container-lowest p-4 type-body-large outline-none focus:border-primary"
        />
        {evalError && (
          <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
            {evalError}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" icon="grading" disabled={evaluating || text.trim().length < 20}>
            {evaluating ? "Corrigindo com IA…" : "Corrigir redação"}
          </Button>
        </div>
      </form>

      {evaluating && (
        <AiGeneratingState
          title="Corrigindo redação pelos critérios do TCF Canada…"
          subtitle="Calculando nota (0–20), nível NCLC e gerando a versão corrigida."
        />
      )}

      {prevEval && (
        <div className="flex flex-col gap-4 rounded-2xl bg-surface-container p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="type-label-medium text-on-surface-variant">Avaliação estimada (TCF Canada)</p>
              <p className="type-headline-small tabular">
                {prevEval.score} / 20 · <span className="text-primary">{prevEval.nclc_label}</span>
              </p>
            </div>
            <Chip>{prevEval.word_count} palavras</Chip>
          </div>
          <p className="type-body-medium">{prevEval.feedback_pt}</p>

          <div className="rounded-xl bg-surface-container-lowest p-3">
            <p className="mb-1 type-label-large text-primary">Versão corrigida sugerida</p>
            <p className="whitespace-pre-wrap type-body-medium">{prevEval.corrected_text}</p>
          </div>

          {prevEval.errors.length > 0 && (
            <div>
              <p className="mb-2 type-title-small">Erros apontados</p>
              <ul className="flex flex-col gap-2">
                {prevEval.errors.map((err, i) => (
                  <li key={`${err.wrong}-${i}`} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-surface-container-lowest p-3">
                    <div className="min-w-0 flex-1">
                      <Chip>{ERROR_CATEGORY_LABEL[err.category]}</Chip>
                      <p className="mt-1 type-body-medium text-error line-through">{err.wrong}</p>
                      <p className="type-body-medium">{err.correct}</p>
                      <p className="text-on-surface-variant type-body-small">{err.explanation}</p>
                    </div>
                    <Button
                      variant="text"
                      icon="bookmark_add"
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          const r = await quickAddErrorFromAi(err);
                          onNotify(r?.message ?? "Erro salvo.");
                        })
                      }
                    >
                      Caderno de erros
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────── Simulador de Fala (EO) ───────── */
function EoRunner({
  exercise,
  content,
  onNotify,
}: {
  exercise: StudyExercise;
  content: EoContent;
  onNotify: (msg: string) => void;
}) {
  const prevNotes = (exercise.submission_json as { notes?: string } | null)?.notes ?? "";
  const [notes, setNotes] = useState(prevNotes);
  const [phase, setPhase] = useState<"idle" | "prep" | "speak">("idle");
  const [secondsLeft, setSecondsLeft] = useState(content.prep_seconds || content.speak_seconds);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (phase === "idle") return;
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          if (phase === "prep") {
            setPhase("speak");
            return content.speak_seconds;
          }
          setPhase("idle");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, content.speak_seconds]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-2xl bg-surface-container-low p-4">
        <p className="type-label-large text-primary">
          Expression Orale · Tâche {content.tache}
        </p>
        <p className="mt-2 type-body-large">{content.prompt_fr}</p>
        <p className="mt-2 text-on-surface-variant type-body-small">{content.instructions_pt}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface-container p-4">
        <div>
          <p className="type-label-medium text-on-surface-variant">
            {phase === "prep" ? "Tempo de preparação" : phase === "speak" ? "Tempo de fala" : "Cronômetro oficial"}
          </p>
          <p className="type-headline-medium tabular">{mm}:{ss}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {content.prep_seconds > 0 && (
            <Button
              variant="tonal"
              icon="hourglass_top"
              onClick={() => {
                setSecondsLeft(content.prep_seconds);
                setPhase("prep");
              }}
            >
              Preparar ({Math.round(content.prep_seconds / 60)} min)
            </Button>
          )}
          <Button
            icon="mic"
            onClick={() => {
              setSecondsLeft(content.speak_seconds);
              setPhase("speak");
            }}
          >
            Falar ({Math.floor(content.speak_seconds / 60)}m{content.speak_seconds % 60 ? `${content.speak_seconds % 60}s` : ""})
          </Button>
          {phase !== "idle" && (
            <Button variant="text" onClick={() => setPhase("idle")}>
              Parar
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-surface-container-low p-4">
          <p className="mb-2 type-title-small">Roteiro de ideias</p>
          <ul className="list-disc pl-5 type-body-medium">
            {content.idea_outline.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-surface-container-low p-4">
          <p className="mb-2 type-title-small">Conectivos B2 sugeridos</p>
          <div className="flex flex-wrap gap-1.5">
            {content.b2_connectors.map((c) => (
              <Chip key={c} tone="primary">{c}</Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label className="type-label-medium text-on-surface-variant">Anotações / autoavaliação após a fala</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Anote palavras que travaram ou ideias que funcionaram bem…"
          className="w-full rounded-2xl border border-outline bg-surface-container-lowest p-3 type-body-medium outline-none focus:border-primary"
        />
        <div className="flex justify-end">
          <Button
            variant="tonal"
            icon="save"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const res = await saveEoNotes(exercise.id, notes);
                onNotify(res?.message ?? "Anotações salvas.");
              })
            }
          >
            Salvar anotações
          </Button>
        </div>
      </div>
    </div>
  );
}
