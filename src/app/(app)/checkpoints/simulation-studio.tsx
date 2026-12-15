"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { logPracticeSession, quickAddErrorFromAi, recordSimulationScore } from "@/app/actions";
import { Button } from "@/components/ui";
import { Chip, Surface } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import { AiGeneratingState } from "@/app/(app)/material-ia/exercises-studio";
import { ERROR_CATEGORY_LABEL } from "@/lib/labels";
import { nclcForScore } from "@/lib/tcf-scale";
import { speakFrench, stopFrenchAudio } from "@/lib/tts-client";
import type {
  CefrLevel,
  TcfSimAudioItem,
  TcfSimEvalResult,
  TcfSimInterviewTurn,
  TcfSimReadItem,
  TcfSimSpeakTask,
  TcfSimWriteTask,
} from "@/lib/types";

type SimSection = "co" | "ce" | "eo" | "ee";
type SessionScores = { co?: number; ce?: number; ee?: number; eo?: number };

export function SimulationStudio({ aiConfigured }: { aiConfigured: boolean }) {
  const [section, setSection] = useState<SimSection>("co");
  const [level, setLevel] = useState<CefrLevel>("B2");
  const [useSources, setUseSources] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [scores, setScores] = useState<SessionScores>({});
  const [savingFull, startSavingFull] = useTransition();

  const filledCount = Object.values(scores).filter((v) => typeof v === "number").length;
  const coNclc = scores.co !== undefined ? nclcForScore("CO", scores.co) : null;
  const ceNclc = scores.ce !== undefined ? nclcForScore("CE", scores.ce) : null;
  const eeNclc = scores.ee !== undefined ? nclcForScore("EE", scores.ee) : null;
  const eoNclc = scores.eo !== undefined ? nclcForScore("EO", scores.eo) : null;
  const allNclc7 =
    filledCount === 4 &&
    (coNclc?.nclc ?? 0) >= 7 &&
    (ceNclc?.nclc ?? 0) >= 7 &&
    (eeNclc?.nclc ?? 0) >= 7 &&
    (eoNclc?.nclc ?? 0) >= 7;

  return (
    <div className="flex flex-col gap-6">
      {!aiConfigured && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl bg-[#ffddb8] px-4 py-3 text-[#5a3200] type-body-medium"
        >
          <Icon name="key" size={20} className="mt-0.5 shrink-0" />
          <div>
            <p className="type-title-small">Configure uma IA para gerar simulações inéditas</p>
            <p className="type-body-small">
              Vá em{" "}
              <Link href="/configuracoes-ia" className="font-semibold underline">
                Configurar IAs
              </Link>{" "}
              para ativar Gemini, OpenAI, Claude ou Grok.
            </p>
          </div>
        </div>
      )}

      {banner && (
        <div className="flex items-center justify-between rounded-xl bg-secondary-container px-4 py-2.5 text-on-secondary-container type-body-medium">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="type-label-large underline">
            Fechar
          </button>
        </div>
      )}

      {/* Barra de configuração da simulação */}
      <Surface tone="container" className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <span className="type-label-medium text-on-surface-variant">Nível-alvo:</span>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as CefrLevel)}
              className="h-9 rounded-xl border border-outline bg-surface-container-lowest px-3 type-label-large"
            >
              {(["A1", "A2", "B1", "B2"] as CefrLevel[]).map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 type-body-small">
            <input
              type="checkbox"
              checked={useSources}
              onChange={(e) => setUseSources(e.target.checked)}
              className="h-4 w-4 accent-[#1F4FA0]"
            />
            Usar PDFs do Material IA quando houver
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["co", "Áudios (CO)", "headphones"],
              ["ce", "Leitura (CE)", "menu_book"],
              ["eo", "Falar (EO)", "record_voice_over"],
              ["ee", "Escrita (EE)", "edit_note"],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                stopFrenchAudio();
                setSection(id);
              }}
              className={`flex h-10 items-center gap-2 rounded-full px-4 type-label-large transition-colors ${
                section === id
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container-lowest text-on-surface hover:bg-surface-container-high"
              }`}
            >
              <Icon name={icon} size={18} />
              {label}
            </button>
          ))}
        </div>
      </Surface>

      {/* Painel do Simulado Completo (CO + CE + EE + EO) */}
      {filledCount > 0 && (
        <Surface tone="low" className="ring-1 ring-outline-variant/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="type-title-small">Simulado Completo ({filledCount}/4 provas concluídas nesta sessão)</p>
              <p className="text-on-surface-variant type-body-small">
                {allNclc7
                  ? "Parabéns! Você atingiu NCLC 7+ nas 4 habilidades."
                  : "Complete as 4 sessões para fechar um simulado completo com conversão NCLC."}
              </p>
            </div>
            <Button
              variant="tonal"
              icon="save"
              disabled={savingFull}
              onClick={() =>
                startSavingFull(async () => {
                  const r = await recordSimulationScore({
                    ...scores,
                    notes: `Simulado completo no portal (${filledCount}/4 habilidades)`,
                  });
                  setBanner(r?.message ?? "Simulado completo salvo no histórico.");
                })
              }
            >
              Salvar simulado ({filledCount}/4)
            </Button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "CO", val: scores.co, max: 699, nclc: coNclc },
              { label: "CE", val: scores.ce, max: 699, nclc: ceNclc },
              { label: "EE", val: scores.ee, max: 20, nclc: eeNclc },
              { label: "EO", val: scores.eo, max: 20, nclc: eoNclc },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-surface-container px-3 py-2">
                <p className="type-label-small text-on-surface-variant">{s.label}</p>
                <p className="type-title-medium tabular">
                  {s.val !== undefined ? `${s.val}/${s.max}` : "—"}
                </p>
                <p className="type-label-small text-primary">{s.nclc ? `${s.nclc.label} (${s.nclc.cefr})` : "Pendente"}</p>
              </div>
            ))}
          </div>
        </Surface>
      )}

      {section === "co" && (
        <CoSimulation
          level={level}
          useSources={useSources}
          aiConfigured={aiConfigured}
          onNotify={setBanner}
          onScore={(v) => setScores((s) => ({ ...s, co: v }))}
        />
      )}
      {section === "ce" && (
        <CeSimulation
          level={level}
          useSources={useSources}
          aiConfigured={aiConfigured}
          onNotify={setBanner}
          onScore={(v) => setScores((s) => ({ ...s, ce: v }))}
        />
      )}
      {section === "eo" && (
        <EoSimulation
          level={level}
          useSources={useSources}
          aiConfigured={aiConfigured}
          onNotify={setBanner}
          onScore={(v) => setScores((s) => ({ ...s, eo: v }))}
        />
      )}
      {section === "ee" && (
        <EeSimulation
          level={level}
          useSources={useSources}
          aiConfigured={aiConfigured}
          onNotify={setBanner}
          onScore={(v) => setScores((s) => ({ ...s, ee: v }))}
        />
      )}
    </div>
  );
}

/* ═══════════════════ 1. SESSÃO DE ÁUDIOS (CO) ═══════════════════ */
function CoSimulation({
  level,
  useSources,
  aiConfigured,
  onNotify,
  onScore,
}: {
  level: CefrLevel;
  useSources: boolean;
  aiConfigured: boolean;
  onNotify: (m: string) => void;
  onScore?: (score: number) => void;
}) {
  const [items, setItems] = useState<TcfSimAudioItem[]>([]);
  const [answers, setAnswers] = useState<number[]>([]);
  const [playedCounts, setPlayedCounts] = useState<number[]>([]);
  const [examMode, setExamMode] = useState(true);
  const [count, setCount] = useState<5 | 15 | 39>(5);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => () => stopFrenchAudio(), []);

  async function generate() {
    setError(null);
    setLoading(true);
    stopFrenchAudio();
    try {
      const res = await fetch("/api/simulacao/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: "co", level, count, useSources }),
      });
      const data = (await res.json()) as { items?: TcfSimAudioItem[]; error?: string };
      if (!res.ok || !data.items) {
        setError(data.error ?? "Erro ao gerar sessão de áudios.");
        return;
      }
      setItems(data.items);
      setAnswers(Array(data.items.length).fill(-1));
      setPlayedCounts(Array(data.items.length).fill(0));
      setFinished(false);
    } catch {
      setError("Erro de rede ao gerar sessão.");
    } finally {
      setLoading(false);
    }
  }

  function playTrack(idx: number) {
    if (examMode && !finished && playedCounts[idx] >= 1) return;
    setSpeakingIdx(idx);
    setPlayedCounts((prev) => prev.map((c, i) => (i === idx ? c + 1 : c)));
    speakFrench(items[idx].audio_script, {
      rate: 0.95,
      onEnd: () => setSpeakingIdx((cur) => (cur === idx ? null : cur)),
    });
  }

  const correctCount = items.reduce((s, it, i) => s + (answers[i] === it.correct_index ? 1 : 0), 0);
  // Mapeia acertos (0..total) na faixa 200..620 para estimar o TCF CO.
  const estimatedCo = items.length ? Math.round(200 + (correctCount / items.length) * 400) : 0;
  const nclc = nclcForScore("CO", estimatedCo);

  function finishAndLogErrors() {
    setFinished(true);
    stopFrenchAudio();
    setSpeakingIdx(null);
    onScore?.(estimatedCo);
    startTransition(async () => {
      let saved = 0;
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        const chosen = answers[i] ?? -1;
        if (chosen !== it.correct_index) {
          const r = await quickAddErrorFromAi({
            category: "compreensao",
            wrong: chosen >= 0 ? `${it.question} → ${it.options[chosen]}` : it.question,
            correct: it.options[it.correct_index] ?? "",
            explanation: it.explanation,
          });
          if (r?.ok) saved += 1;
        }
      }
      if (saved > 0) onNotify(`${saved} erro(s) da sessão de áudios salvos no Caderno de erros.`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60">
        <div>
          <h3 className="type-title-medium">Sessão de Áudios · Compréhension Orale</h3>
          <p className="text-on-surface-variant type-body-small">
            {count} faixas em francês no estilo TCF Canada. No modo Exame real, cada áudio toca apenas 1 vez.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Quantidade de questões CO"
            value={count}
            onChange={(e) => setCount(Number(e.target.value) as 5 | 15 | 39)}
            className="h-9 rounded-xl border border-outline bg-surface-container-lowest px-3 type-label-medium"
          >
            <option value={5}>5 questões (rápido)</option>
            <option value={15}>15 questões (médio)</option>
            <option value={39}>39 questões (oficial)</option>
          </select>
          <label className="flex cursor-pointer items-center gap-2 type-body-small">
            <input
              type="checkbox"
              checked={examMode}
              onChange={(e) => setExamMode(e.target.checked)}
              className="h-4 w-4 accent-[#1F4FA0]"
            />
            Modo exame real (1 áudio)
          </label>
          <Button icon="headphones" disabled={loading || !aiConfigured} onClick={generate}>
            {loading ? "Gerando áudios…" : items.length ? "Nova sessão CO" : "Iniciar sessão de áudios"}
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {error}
        </p>
      )}

      {loading && (
        <AiGeneratingState
          title="Preparando sessão de Compreensão Oral…"
          subtitle={`Gerando ${count} áudios em francês e questões no formato oficial do TCF Canada.`}
        />
      )}

      {!loading && items.length > 0 && (
        <>
          {finished && (
            <Surface tone="primary" className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="type-label-large">Resultado estimado da sessão CO</p>
                <p className="mt-1 type-headline-small tabular">
                  {correctCount}/{items.length} acertos · ~{estimatedCo} / 699 ({nclc?.label})
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="tonal"
                  icon="save"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await recordSimulationScore({ co: estimatedCo, notes: "Simulação CO no portal" });
                      onNotify(r?.message ?? "Nota salva.");
                    })
                  }
                >
                  Salvar nota no histórico
                </Button>
                <Button
                  variant="text"
                  icon="timer"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await logPracticeSession({
                        skill: "CO",
                        duration_min: 20,
                        notes: `Simulação CO (${correctCount}/${items.length})`,
                      });
                      onNotify(r?.message ?? "Sessão registrada.");
                    })
                  }
                >
                  Registrar 20 min
                </Button>
              </div>
            </Surface>
          )}

          <ol className="flex flex-col gap-4">
            {items.map((it, idx) => {
              const chosen = answers[idx] ?? -1;
              const blocked = examMode && !finished && playedCounts[idx] >= 1;
              return (
                <li
                  key={it.id}
                  className="rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Chip tone="primary">Faixa {idx + 1}</Chip>
                      <Chip>{it.level}</Chip>
                      <span className="type-title-small">{it.audio_title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {speakingIdx === idx ? (
                        <Button
                          variant="tonal"
                          icon="stop"
                          onClick={() => {
                            stopFrenchAudio();
                            setSpeakingIdx(null);
                          }}
                        >
                          Parar
                        </Button>
                      ) : (
                        <Button
                          variant={blocked ? "outlined" : "tonal"}
                          icon="play_arrow"
                          disabled={blocked}
                          onClick={() => playTrack(idx)}
                        >
                          {blocked ? "Áudio já reproduzido" : playedCounts[idx] > 0 ? "Ouvir novamente" : "Ouvir áudio"}
                        </Button>
                      )}
                    </div>
                  </div>

                  <p className="mt-3 type-title-small">{it.question}</p>
                  <div className="mt-2 grid gap-2">
                    {it.options.map((opt, oi) => {
                      const sel = chosen === oi;
                      const right = oi === it.correct_index;
                      let cls = "border-outline-variant bg-surface-container-low/40 hover:bg-surface-container";
                      if (finished) {
                        if (right) cls = "border-[#2e7d32] bg-[#d7ecd3] text-[#0f3a14]";
                        else if (sel) cls = "border-error bg-error-container text-on-error-container";
                      } else if (sel) {
                        cls = "border-primary bg-primary-container text-on-primary-container";
                      }
                      return (
                        <button
                          key={`${it.id}-${oi}`}
                          type="button"
                          disabled={finished}
                          onClick={() => setAnswers((prev) => prev.map((v, p) => (p === idx ? oi : v)))}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left type-body-medium ${cls}`}
                        >
                          <span className="type-label-large">{String.fromCharCode(65 + oi)})</span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  {finished && (
                    <div className="mt-3 border-t border-outline-variant pt-3">
                      <p className="type-body-small">
                        <strong>Transcrição:</strong> <em>{it.audio_script}</em>
                      </p>
                      <p className="mt-1 type-body-small text-on-surface-variant">{it.explanation}</p>
                      {(it.transcript_translation || (it.option_explanations_pt && it.option_explanations_pt.length > 0)) && (
                        <details className="mt-2 rounded-xl bg-surface-container-low px-3 py-2">
                          <summary className="cursor-pointer type-label-medium text-primary">
                            Ver transcrição traduzida e por que as outras estão erradas
                          </summary>
                          <div className="mt-2 flex flex-col gap-2 type-body-small text-on-surface-variant">
                            {it.transcript_translation && (
                              <p>
                                <strong>Tradução (PT):</strong> {it.transcript_translation}
                              </p>
                            )}
                            {it.option_explanations_pt && it.option_explanations_pt.length > 0 && (
                              <ul className="flex flex-col gap-1">
                                {it.option_explanations_pt.map((exp, ei) => (
                                  <li key={ei}>
                                    <strong>{String.fromCharCode(65 + ei)})</strong> {exp}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {!finished && (
            <div className="flex justify-end">
              <Button icon="check" disabled={pending || answers.some((a) => a === -1)} onClick={finishAndLogErrors}>
                Finalizar e corrigir sessão CO
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ═══════════════════ 1B. SESSÃO DE LEITURA (CE) ═══════════════════ */
function CeSimulation({
  level,
  useSources,
  aiConfigured,
  onNotify,
  onScore,
}: {
  level: CefrLevel;
  useSources: boolean;
  aiConfigured: boolean;
  onNotify: (m: string) => void;
  onScore?: (score: number) => void;
}) {
  const [items, setItems] = useState<TcfSimReadItem[]>([]);
  const [answers, setAnswers] = useState<number[]>([]);
  const [count, setCount] = useState<5 | 15 | 39>(5);
  const [finished, setFinished] = useState(false);
  const [secLeft, setSecLeft] = useState(20 * 60);
  const [timerActive, setTimerActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!timerActive || finished) return;
    const id = setInterval(() => {
      setSecLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [timerActive, finished]);

  async function generate() {
    setError(null);
    setLoading(true);
    setFinished(false);
    try {
      const res = await fetch("/api/simulacao/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: "ce", level, count, useSources }),
      });
      const data = (await res.json()) as { items?: TcfSimReadItem[]; error?: string };
      if (!res.ok || !data.items) {
        setError(data.error ?? "Erro ao gerar sessão de leitura.");
        return;
      }
      setItems(data.items);
      setAnswers(new Array(data.items.length).fill(-1));
      setSecLeft((count === 39 ? 60 : count === 15 ? 30 : 20) * 60);
      setTimerActive(true);
    } catch {
      setError("Erro de rede ao gerar sessão.");
    } finally {
      setLoading(false);
    }
  }

  const correctCount = items.reduce((s, it, i) => s + (answers[i] === it.correct_index ? 1 : 0), 0);
  const estimatedCe = items.length ? Math.round(200 + (correctCount / items.length) * 400) : 0;
  const nclc = nclcForScore("CE", estimatedCe);
  const mm = String(Math.floor(secLeft / 60)).padStart(2, "0");
  const ss = String(secLeft % 60).padStart(2, "0");

  function finishAndLogErrors() {
    setFinished(true);
    setTimerActive(false);
    onScore?.(estimatedCe);
    startTransition(async () => {
      let saved = 0;
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        const chosen = answers[i] ?? -1;
        if (chosen !== it.correct_index) {
          const r = await quickAddErrorFromAi({
            category: "compreensao",
            wrong: chosen >= 0 ? `${it.question} → ${it.options[chosen]}` : it.question,
            correct: it.options[it.correct_index] ?? "",
            explanation: it.explanation,
          });
          if (r?.ok) saved += 1;
        }
      }
      if (saved > 0) onNotify(`${saved} erro(s) da sessão de leitura salvos no Caderno de erros.`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60">
        <div>
          <h2 className="type-title-medium">Sessão de Leitura (Compréhension Écrite)</h2>
          <p className="text-on-surface-variant type-body-small">
            {count} textos autênticos no estilo TCF Canada com QCM, nota estimada (0–699) e tradução comentada.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Quantidade de questões CE"
            value={count}
            onChange={(e) => setCount(Number(e.target.value) as 5 | 15 | 39)}
            className="h-9 rounded-xl border border-outline bg-surface-container-lowest px-3 type-label-medium"
          >
            <option value={5}>5 textos (rápido)</option>
            <option value={15}>15 textos (médio)</option>
            <option value={39}>39 textos (oficial)</option>
          </select>
          {items.length > 0 && (
            <span className="rounded-full bg-surface-container px-3 py-1.5 type-label-large tabular">
              {mm}:{ss}
            </span>
          )}
          <Button icon="menu_book" disabled={loading || !aiConfigured} onClick={generate}>
            {loading ? "Gerando textos…" : items.length ? "Nova bateria CE" : "Iniciar sessão CE"}
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {error}
        </p>
      )}

      {loading && (
        <AiGeneratingState
          title="Preparando sua bateria de Compreensão Escrita…"
          subtitle={`Gerando ${count} textos autênticos em francês e questões no formato do TCF Canada.`}
        />
      )}

      {!loading && items.length > 0 && (
        <>
          {finished && (
            <Surface tone="primary" className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="type-label-large">Resultado estimado da sessão CE</p>
                <p className="mt-1 type-headline-small tabular">
                  {correctCount}/{items.length} acertos · ~{estimatedCe} / 699 ({nclc?.label})
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="tonal"
                  icon="save"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await recordSimulationScore({ ce: estimatedCe, notes: "Simulação CE no portal" });
                      onNotify(r?.message ?? "Nota salva.");
                    })
                  }
                >
                  Salvar nota no histórico
                </Button>
                <Button
                  variant="text"
                  icon="timer"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await logPracticeSession({
                        skill: "CE",
                        duration_min: 20,
                        notes: `Simulação CE (${correctCount}/${items.length})`,
                      });
                      onNotify(r?.message ?? "Sessão registrada.");
                    })
                  }
                >
                  Registrar 20 min
                </Button>
              </div>
            </Surface>
          )}

          <ol className="flex flex-col gap-4">
            {items.map((it, idx) => {
              const chosen = answers[idx] ?? -1;
              return (
                <li
                  key={it.id}
                  className="rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone="primary">Texto {idx + 1}</Chip>
                    <Chip>{it.level}</Chip>
                    <span className="type-title-small">{it.title}</span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-surface-container-low p-3.5 type-body-medium">
                    {it.passage}
                  </p>
                  <p className="mt-3 type-title-small">{it.question}</p>
                  <div className="mt-2 grid gap-2">
                    {it.options.map((opt, oi) => {
                      const sel = chosen === oi;
                      const right = oi === it.correct_index;
                      let cls = "border-outline-variant bg-surface-container-low/40 hover:bg-surface-container";
                      if (finished) {
                        if (right) cls = "border-[#2e7d32] bg-[#d7ecd3] text-[#0f3a14]";
                        else if (sel) cls = "border-error bg-error-container text-on-error-container";
                      } else if (sel) {
                        cls = "border-primary bg-primary-container text-on-primary-container";
                      }
                      return (
                        <button
                          key={`${it.id}-${oi}`}
                          type="button"
                          disabled={finished}
                          onClick={() => setAnswers((prev) => prev.map((v, p) => (p === idx ? oi : v)))}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left type-body-medium ${cls}`}
                        >
                          <span className="type-label-large">{String.fromCharCode(65 + oi)})</span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  {finished && (
                    <div className="mt-3 border-t border-outline-variant pt-3">
                      <p className="type-body-small text-on-surface-variant">{it.explanation}</p>
                      {(it.passage_translation || (it.option_explanations_pt && it.option_explanations_pt.length > 0)) && (
                        <details className="mt-2 rounded-xl bg-surface-container-low px-3 py-2">
                          <summary className="cursor-pointer type-label-medium text-primary">
                            Ver texto traduzido e por que as outras estão erradas
                          </summary>
                          <div className="mt-2 flex flex-col gap-2 type-body-small text-on-surface-variant">
                            {it.passage_translation && (
                              <p>
                                <strong>Tradução (PT):</strong> {it.passage_translation}
                              </p>
                            )}
                            {it.option_explanations_pt && it.option_explanations_pt.length > 0 && (
                              <ul className="flex flex-col gap-1">
                                {it.option_explanations_pt.map((exp, ei) => (
                                  <li key={ei}>
                                    <strong>{String.fromCharCode(65 + ei)})</strong> {exp}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {!finished && (
            <div className="flex justify-end">
              <Button icon="check" disabled={pending || answers.some((a) => a === -1)} onClick={finishAndLogErrors}>
                Finalizar e corrigir sessão CE
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ═══════════════════ 2. SESSÃO DE FALAR (EO) ═══════════════════ */
function EoSimulation({
  level,
  useSources,
  aiConfigured,
  onNotify,
  onScore,
}: {
  level: CefrLevel;
  useSources: boolean;
  aiConfigured: boolean;
  onNotify: (m: string) => void;
  onScore?: (score: number) => void;
}) {
  const [tasks, setTasks] = useState<TcfSimSpeakTask[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [transcripts, setTranscripts] = useState<string[]>(["", "", ""]);
  const [evals, setEvals] = useState<(TcfSimEvalResult | null)[]>([null, null, null]);
  const [audioUrls, setAudioUrls] = useState<(string | null)[]>([null, null, null]);

  // Cronômetro
  const [timerPhase, setTimerPhase] = useState<"idle" | "prep" | "speak">("idle");
  const [secLeft, setSecLeft] = useState(0);

  // Gravação de voz (MediaRecorder) + ditado opcional
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Entrevista ao vivo (Tâche 2)
  const [interviewTurns, setInterviewTurns] = useState<TcfSimInterviewTurn[]>([]);
  const [interviewInput, setInterviewInput] = useState("");
  const [interviewLoading, setInterviewLoading] = useState(false);

  // Transcrição via IA (Whisper / Gemini)
  const [audioBlobs, setAudioBlobs] = useState<(Blob | null)[]>([null, null, null]);
  const [transcribing, setTranscribing] = useState(false);

  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (timerPhase === "idle") return;
    const id = setInterval(() => {
      setSecLeft((s) => {
        if (s <= 1) {
          if (timerPhase === "prep" && tasks[activeIdx]) {
            setTimerPhase("speak");
            return tasks[activeIdx].speak_seconds;
          }
          setTimerPhase("idle");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerPhase, activeIdx, tasks]);

  async function generate() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/simulacao/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: "eo", level, useSources }),
      });
      const data = (await res.json()) as { tasks?: TcfSimSpeakTask[]; error?: string };
      if (!res.ok || !data.tasks) {
        setError(data.error ?? "Erro ao gerar sessão oral.");
        return;
      }
      setTasks(data.tasks);
      setActiveIdx(0);
      setTranscripts(["", "", ""]);
      setEvals([null, null, null]);
      setAudioUrls([null, null, null]);
      setAudioBlobs([null, null, null]);
      setInterviewTurns([]);
      setTimerPhase("idle");
    } catch {
      setError("Erro de rede ao gerar sessão.");
    } finally {
      setLoading(false);
    }
  }

  async function toggleRecord() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onNotify("Gravação de microfone indisponível neste navegador.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const url = URL.createObjectURL(blob);
        setAudioUrls((prev) => prev.map((u, i) => (i === activeIdx ? url : u)));
        setAudioBlobs((prev) => prev.map((b, i) => (i === activeIdx ? blob : b)));
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      onNotify("Permita o uso do microfone no navegador para gravar sua fala.");
    }
  }

  function dictateFrench() {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SR) {
      onNotify("Ditado automático não suportado neste navegador; digite o resumo/transcrição abaixo.");
      return;
    }
    const rec = new SR();
    rec.lang = "fr-FR";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const spoken = Array.from(ev.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (spoken) {
        setTranscripts((prev) =>
          prev.map((t, i) => (i === activeIdx ? `${t}${t ? " " : ""}${spoken}` : t)),
        );
      }
    };
    rec.start();
  }

  async function transcribeRecording() {
    const blob = audioBlobs[activeIdx];
    if (!blob || transcribing) return;
    setError(null);
    setTranscribing(true);
    try {
      const form = new FormData();
      form.append("audio", blob, `tache-${activeIdx + 1}.webm`);
      const res = await fetch("/api/simulacao/transcribe", { method: "POST", body: form });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        setError(data.error ?? "Não foi possível transcrever a gravação.");
        return;
      }
      setTranscripts((prev) => prev.map((t, i) => (i === activeIdx ? `${t}${t ? "\n" : ""}${data.text}` : t)));
      onNotify("Gravação transcrita automaticamente em francês.");
    } catch {
      setError("Erro de rede ao transcrever gravação.");
    } finally {
      setTranscribing(false);
    }
  }

  async function evaluateCurrent() {
    const t = tasks[activeIdx];
    const text = transcripts[activeIdx]?.trim() ?? "";
    if (!t || text.length < 15) return;
    setError(null);
    setEvaluating(true);
    try {
      const res = await fetch("/api/simulacao/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: "eo",
          tache: t.tache,
          level,
          promptFr: t.prompt_fr,
          text,
        }),
      });
      const data = (await res.json()) as { result?: TcfSimEvalResult; addedErrors?: number; error?: string };
      if (!res.ok || !data.result) {
        setError(data.error ?? "Não foi possível avaliar a fala.");
        return;
      }
      setEvals((prev) => {
        const next = prev.map((v, i) => (i === activeIdx ? data.result! : v));
        const sc = next.filter((e): e is TcfSimEvalResult => e !== null);
        if (sc.length > 0) {
          onScore?.(Math.round((sc.reduce((s, e) => s + e.score, 0) / sc.length) * 2) / 2);
        }
        return next;
      });
      if (data.addedErrors && data.addedErrors > 0) {
        onNotify(`${data.addedErrors} erro(s) salvos automaticamente no Caderno de erros.`);
      }
    } catch {
      setError("Erro de rede ao avaliar.");
    } finally {
      setEvaluating(false);
    }
  }

  async function sendInterviewTurn(raw?: string) {
    const t = tasks[activeIdx];
    const msg = (raw ?? interviewInput).trim();
    if (!t || !msg || interviewLoading) return;
    setError(null);
    setInterviewLoading(true);
    const nextHistory: TcfSimInterviewTurn[] = [...interviewTurns, { role: "candidate", text: msg }];
    setInterviewTurns(nextHistory);
    if (!raw) setInterviewInput("");
    try {
      const res = await fetch("/api/simulacao/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level,
          promptFr: t.prompt_fr,
          userMessage: msg,
          history: interviewTurns,
        }),
      });
      const data = (await res.json()) as { reply_fr?: string; error?: string };
      if (!res.ok || !data.reply_fr) {
        setError(data.error ?? "Não foi possível obter resposta do examinador.");
        return;
      }
      setInterviewTurns((prev) => [...prev, { role: "examiner", text: data.reply_fr! }]);
      speakFrench(data.reply_fr, { rate: 0.95 });
    } catch {
      setError("Erro de rede na entrevista.");
    } finally {
      setInterviewLoading(false);
    }
  }

  function dictateInterviewTurn() {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SR) {
      onNotify("Ditado automático não suportado neste navegador; digite sua pergunta em francês.");
      return;
    }
    const rec = new SR();
    rec.lang = "fr-FR";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const text = Array.from(ev.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) setInterviewInput((prev) => (prev ? `${prev} ${text}` : text));
    };
    rec.start();
  }

  const current = tasks[activeIdx];
  const scored = evals.filter((e): e is TcfSimEvalResult => e !== null);
  const avgEo = scored.length
    ? Math.round((scored.reduce((s, e) => s + e.score, 0) / scored.length) * 2) / 2
    : null;
  const mm = String(Math.floor(secLeft / 60)).padStart(2, "0");
  const ss = String(secLeft % 60).padStart(2, "0");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60">
        <div>
          <h3 className="type-title-medium">Sessão de Falar · Expression Orale (3 Tâches)</h3>
          <p className="text-on-surface-variant type-body-small">
            Grave sua fala para se ouvir, use o cronômetro oficial e avalie sua transcrição com a IA.
          </p>
        </div>
        <Button icon="record_voice_over" disabled={loading || !aiConfigured} onClick={generate}>
          {loading ? "Gerando Tâches…" : tasks.length ? "Nova sessão EO" : "Iniciar sessão de fala"}
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {error}
        </p>
      )}

      {loading && (
        <AiGeneratingState
          title="Montando as 3 Tâches de Expression Orale…"
          subtitle="Gerando entrevista dirigida, interação e argumentação no formato TCF Canada."
        />
      )}

      {!loading && current && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {tasks.map((t, i) => (
                <button
                  key={t.tache}
                  type="button"
                  onClick={() => {
                    setActiveIdx(i);
                    setTimerPhase("idle");
                  }}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-2 type-label-large ${
                    activeIdx === i
                      ? "bg-primary text-on-primary"
                      : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                  }`}
                >
                  Tâche {t.tache}
                  {evals[i] && <Icon name="check_circle" size={14} />}
                </button>
              ))}
            </div>
            {avgEo !== null && (
              <Button
                variant="tonal"
                icon="save"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await recordSimulationScore({ eo: avgEo, notes: "Simulação EO no portal" });
                    onNotify(r?.message ?? "Nota salva.");
                  })
                }
              >
                Salvar média EO ({avgEo}/20)
              </Button>
            )}
          </div>

          <div className="rounded-[24px] bg-surface-container-lowest p-5 ring-1 ring-outline-variant/60">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/60 pb-4">
              <div>
                <p className="type-label-large text-primary">Tâche {current.tache}</p>
                <p className="mt-1 type-body-large">{current.prompt_fr}</p>
                <p className="mt-1 text-on-surface-variant type-body-small">{current.context_pt}</p>
              </div>
              <Button
                variant="text"
                icon="volume_up"
                onClick={() => speakFrench(current.prompt_fr, { rate: 0.9 })}
              >
                Ouvir enunciado
              </Button>
            </div>

            {/* Cronômetro + Gravador */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-container p-4">
              <div>
                <p className="type-label-medium text-on-surface-variant">
                  {timerPhase === "prep" ? "Preparação" : timerPhase === "speak" ? "Falando" : "Cronômetro oficial"}
                </p>
                <p className="type-headline-medium tabular">{timerPhase === "idle" ? "--:--" : `${mm}:${ss}`}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {current.prep_seconds > 0 && (
                  <Button
                    variant="tonal"
                    onClick={() => {
                      setSecLeft(current.prep_seconds);
                      setTimerPhase("prep");
                    }}
                  >
                    Preparar ({Math.round(current.prep_seconds / 60)} min)
                  </Button>
                )}
                <Button
                  variant="tonal"
                  onClick={() => {
                    setSecLeft(current.speak_seconds);
                    setTimerPhase("speak");
                  }}
                >
                  Cronometrar fala ({Math.floor(current.speak_seconds / 60)}m{current.speak_seconds % 60 ? `${current.speak_seconds % 60}s` : ""})
                </Button>
                <Button variant={recording ? "outlined" : "filled"} icon={recording ? "stop" : "mic"} onClick={toggleRecord}>
                  {recording ? "Parar gravação" : "Gravar voz"}
                </Button>
              </div>
            </div>

            {audioUrls[activeIdx] && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-surface-container-low px-3 py-2">
                <span className="type-label-medium text-on-surface-variant">Sua gravação:</span>
                <audio controls src={audioUrls[activeIdx]!} className="h-9 min-w-[180px] flex-1" />
                {audioBlobs[activeIdx] && (
                  <Button
                    variant="tonal"
                    icon="transcribe"
                    disabled={transcribing}
                    onClick={transcribeRecording}
                  >
                    {transcribing ? "Transcrevendo…" : "Transcrever gravação (IA)"}
                  </Button>
                )}
              </div>
            )}

            <TcfConnectorsGuide tache={current.tache} />

            {current.b2_tips.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {current.b2_tips.map((tip) => (
                  <Chip key={tip}>{tip}</Chip>
                ))}
              </div>
            )}

            {current.tache === 2 && (
              <div className="mt-4 rounded-2xl border border-outline-variant bg-surface-container-low p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="type-title-small">Entrevista ao vivo com examinador de IA (Tâche 2)</p>
                    <p className="text-on-surface-variant type-body-small">
                      Faça suas perguntas em francês; a IA responde em voz alta como o interlocutor da prova.
                    </p>
                  </div>
                  {interviewTurns.some((t) => t.role === "candidate") && (
                    <Button
                      variant="tonal"
                      icon="content_copy"
                      onClick={() => {
                        const cand = interviewTurns
                          .filter((t) => t.role === "candidate")
                          .map((t) => t.text)
                          .join("\n");
                        setTranscripts((prev) => prev.map((v, i) => (i === 1 ? cand : v)));
                      }}
                    >
                      Usar falas na avaliação
                    </Button>
                  )}
                </div>

                {interviewTurns.length > 0 && (
                  <div className="mt-3 flex max-h-60 flex-col gap-2 overflow-y-auto rounded-xl bg-surface-container-lowest p-3">
                    {interviewTurns.map((turn, ti) => (
                      <div
                        key={ti}
                        className={`max-w-[88%] rounded-2xl px-3 py-2 type-body-medium ${
                          turn.role === "candidate"
                            ? "ml-auto bg-primary-container text-on-primary-container"
                            : "bg-surface-container text-on-surface"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="type-label-small opacity-75">
                            {turn.role === "candidate" ? "Você" : "Examinateur"}
                          </span>
                          {turn.role === "examiner" && (
                            <button
                              type="button"
                              aria-label="Ouvir resposta do examinador"
                              onClick={() => speakFrench(turn.text, { rate: 0.95 })}
                              className="text-primary hover:opacity-80"
                            >
                              <Icon name="volume_up" size={16} />
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5">{turn.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={interviewInput}
                    onChange={(e) => setInterviewInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void sendInterviewTurn();
                      }
                    }}
                    placeholder="Pergunte em francês (ex.: Bonjour, quels sont les horaires ?)"
                    className="min-w-0 flex-1 rounded-xl border border-outline bg-surface-container-lowest px-3 py-2 type-body-medium outline-none focus:border-primary"
                  />
                  <Button variant="tonal" icon="mic" onClick={dictateInterviewTurn}>
                    Ditar
                  </Button>
                  <Button
                    icon="send"
                    disabled={interviewLoading || !interviewInput.trim()}
                    onClick={() => void sendInterviewTurn()}
                  >
                    {interviewLoading ? "Respondendo…" : "Enviar"}
                  </Button>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="type-label-medium text-on-surface-variant">Transcrição / texto da sua fala</span>
                <Button variant="text" icon="speech_to_text" onClick={dictateFrench}>
                  Ditar em francês
                </Button>
              </div>
              <textarea
                rows={4}
                value={transcripts[activeIdx] ?? ""}
                onChange={(e) =>
                  setTranscripts((prev) => prev.map((v, i) => (i === activeIdx ? e.target.value : v)))
                }
                placeholder="Dite ou escreva em francês o que você falou para receber a avaliação da IA…"
                className="w-full rounded-2xl border border-outline bg-surface-container-lowest p-3 type-body-medium outline-none focus:border-primary"
              />
              <div className="flex justify-end">
                <Button
                  icon="grading"
                  disabled={evaluating || (transcripts[activeIdx]?.trim().length ?? 0) < 15}
                  onClick={evaluateCurrent}
                >
                  {evaluating ? "Avaliando…" : "Avaliar fala com IA"}
                </Button>
              </div>
            </div>

            {evaluating && (
              <div className="mt-4">
                <AiGeneratingState
                  title="Avaliando sua fala…"
                  subtitle="Calculando nota (0–20), NCLC e sugerindo versão aprimorada."
                />
              </div>
            )}

            {evals[activeIdx] && <EvalBox result={evals[activeIdx]!} />}
          </div>
        </>
      )}
    </div>
  );
}

/* ═══════════════════ 3. SESSÃO DE ESCRITA (EE) ═══════════════════ */
function EeSimulation({
  level,
  useSources,
  aiConfigured,
  onNotify,
  onScore,
}: {
  level: CefrLevel;
  useSources: boolean;
  aiConfigured: boolean;
  onNotify: (m: string) => void;
  onScore?: (score: number) => void;
}) {
  const [tasks, setTasks] = useState<TcfSimWriteTask[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [texts, setTexts] = useState<string[]>(["", "", ""]);
  const [evals, setEvals] = useState<(TcfSimEvalResult | null)[]>([null, null, null]);
  const [timerRunning, setTimerRunning] = useState(false);
  const [secLeft, setSecLeft] = useState(60 * 60);
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setSecLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  async function generate() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/simulacao/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: "ee", level, useSources }),
      });
      const data = (await res.json()) as { tasks?: TcfSimWriteTask[]; error?: string };
      if (!res.ok || !data.tasks) {
        setError(data.error ?? "Erro ao gerar prova de escrita.");
        return;
      }
      setTasks(data.tasks);
      setActiveIdx(0);
      setTexts(["", "", ""]);
      setEvals([null, null, null]);
      setSecLeft(60 * 60);
      setTimerRunning(true);
    } catch {
      setError("Erro de rede ao gerar prova.");
    } finally {
      setLoading(false);
    }
  }

  async function evaluateCurrent() {
    const t = tasks[activeIdx];
    const body = texts[activeIdx]?.trim() ?? "";
    if (!t || body.length < 20) return;
    setError(null);
    setEvaluating(true);
    try {
      const res = await fetch("/api/simulacao/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: "ee",
          tache: t.tache,
          level,
          promptFr: t.prompt_fr,
          minWords: t.min_words,
          maxWords: t.max_words,
          text: body,
        }),
      });
      const data = (await res.json()) as { result?: TcfSimEvalResult; addedErrors?: number; error?: string };
      if (!res.ok || !data.result) {
        setError(data.error ?? "Não foi possível corrigir a tarefa.");
        return;
      }
      setEvals((prev) => {
        const next = prev.map((v, i) => (i === activeIdx ? data.result! : v));
        const sc = next.filter((e): e is TcfSimEvalResult => e !== null);
        if (sc.length > 0) {
          onScore?.(Math.round((sc.reduce((s, e) => s + e.score, 0) / sc.length) * 2) / 2);
        }
        return next;
      });
      if (data.addedErrors && data.addedErrors > 0) {
        onNotify(`${data.addedErrors} erro(s) salvos automaticamente no Caderno de erros.`);
      }
    } catch {
      setError("Erro de rede ao corrigir.");
    } finally {
      setEvaluating(false);
    }
  }

  const current = tasks[activeIdx];
  const words = (texts[activeIdx] ?? "").trim().split(/\s+/).filter(Boolean).length;
  const scored = evals.filter((e): e is TcfSimEvalResult => e !== null);
  const avgEe = scored.length
    ? Math.round((scored.reduce((s, e) => s + e.score, 0) / scored.length) * 2) / 2
    : null;
  const mm = String(Math.floor(secLeft / 60)).padStart(2, "0");
  const ss = String(secLeft % 60).padStart(2, "0");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60">
        <div>
          <h3 className="type-title-medium">Sessão de Escrita · Expression Écrite (3 Tâches · 60 min)</h3>
          <p className="text-on-surface-variant type-body-small">
            Cronômetro único de 60 minutos e contador de palavras oficial por tarefa.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {tasks.length > 0 && (
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="flex items-center gap-1.5 rounded-full bg-surface-container px-3.5 py-1.5 type-label-large tabular"
            >
              <Icon name={timerRunning ? "pause" : "play_arrow"} size={18} />
              {mm}:{ss}
            </button>
          )}
          <Button icon="edit_note" disabled={loading || !aiConfigured} onClick={generate}>
            {loading ? "Gerando prova…" : tasks.length ? "Nova prova EE" : "Iniciar sessão de escrita"}
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {error}
        </p>
      )}

      {loading && (
        <AiGeneratingState
          title="Gerando prova completa de Expression Écrite…"
          subtitle="Criando as 3 Tâches oficiais do TCF Canada com limites de palavras."
        />
      )}

      {!loading && current && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {tasks.map((t, i) => (
                <button
                  key={t.tache}
                  type="button"
                  onClick={() => setActiveIdx(i)}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-2 type-label-large ${
                    activeIdx === i
                      ? "bg-primary text-on-primary"
                      : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                  }`}
                >
                  Tâche {t.tache} ({t.min_words}–{t.max_words})
                  {evals[i] && <Icon name="check_circle" size={14} />}
                </button>
              ))}
            </div>
            {avgEe !== null && (
              <div className="flex gap-2">
                <Button
                  variant="tonal"
                  icon="save"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await recordSimulationScore({ ee: avgEe, notes: "Simulação EE no portal" });
                      onNotify(r?.message ?? "Nota salva.");
                    })
                  }
                >
                  Salvar média EE ({avgEe}/20)
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-[24px] bg-surface-container-lowest p-5 ring-1 ring-outline-variant/60">
            <p className="type-label-large text-primary">
              Tâche {current.tache} · {current.min_words}–{current.max_words} palavras
            </p>
            <p className="mt-2 type-body-large">{current.prompt_fr}</p>
            <p className="mt-1 text-on-surface-variant type-body-small">{current.instructions_pt}</p>

            <TcfConnectorsGuide tache={current.tache} />

            <div className="mt-4 flex items-center justify-between">
              <span className="type-label-medium text-on-surface-variant">Seu texto em francês</span>
              <span
                className={`type-label-large tabular ${
                  words >= current.min_words && words <= current.max_words ? "text-[#0f3a14]" : "text-on-surface-variant"
                }`}
              >
                {words} palavras (meta: {current.min_words}–{current.max_words})
              </span>
            </div>
            <textarea
              rows={8}
              value={texts[activeIdx] ?? ""}
              onChange={(e) => setTexts((prev) => prev.map((v, i) => (i === activeIdx ? e.target.value : v)))}
              placeholder="Écrivez votre réponse ici…"
              className="mt-2 w-full rounded-2xl border border-outline bg-surface-container-lowest p-4 type-body-large outline-none focus:border-primary"
            />
            <div className="mt-3 flex justify-end">
              <Button
                icon="grading"
                disabled={evaluating || (texts[activeIdx]?.trim().length ?? 0) < 20}
                onClick={evaluateCurrent}
              >
                {evaluating ? "Corrigindo…" : `Corrigir Tâche ${current.tache}`}
              </Button>
            </div>

            {evaluating && (
              <div className="mt-4">
                <AiGeneratingState
                  title={`Corrigindo Tâche ${current.tache}…`}
                  subtitle="Avaliando pelos critérios oficiais do TCF Canada."
                />
              </div>
            )}

            {evals[activeIdx] && <EvalBox result={evals[activeIdx]!} />}
          </div>
        </>
      )}
    </div>
  );
}

function EvalBox({ result }: { result: TcfSimEvalResult }) {
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-surface-container p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="type-headline-small tabular">
          {result.score} / 20 · <span className="text-primary">{result.nclc_label}</span>
        </p>
        {result.errors.length > 0 && <Chip tone="success">Erros salvos no Caderno de erros</Chip>}
      </div>
      {result.criteria_breakdown && result.criteria_breakdown.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {result.criteria_breakdown.map((c) => (
            <div key={c.name} className="rounded-xl bg-surface-container-lowest p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label-medium">{c.name}</span>
                <span className="type-label-large text-primary tabular">{c.score}/20</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-container-high">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, Math.round((c.score / 20) * 100))}%` }}
                />
              </div>
              {c.comment && <p className="mt-1 text-on-surface-variant type-body-small">{c.comment}</p>}
            </div>
          ))}
        </div>
      )}
      <p className="type-body-medium">{result.feedback_pt}</p>
      <div className="rounded-xl bg-surface-container-lowest p-3">
        <p className="mb-1 type-label-large text-primary">Versão sugerida</p>
        <p className="whitespace-pre-wrap type-body-medium">{result.corrected_text}</p>
      </div>
      {result.errors.length > 0 && (
        <ul className="flex flex-col gap-2">
          {result.errors.map((err, i) => (
            <li key={`${err.wrong}-${i}`} className="rounded-xl bg-surface-container-lowest p-3">
              <Chip>{ERROR_CATEGORY_LABEL[err.category]}</Chip>
              <p className="mt-1 type-body-medium text-error line-through">{err.wrong}</p>
              <p className="type-body-medium">{err.correct}</p>
              <p className="text-on-surface-variant type-body-small">{err.explanation}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const CONNECTORS_BY_TACHE: Record<1 | 2 | 3, { group: string; phrases: string[] }[]> = {
  1: [
    { group: "Abertura / Apresentação", phrases: ["Je m'appelle…", "Actuellement, je travaille comme…", "Depuis deux ans…"] },
    { group: "E-mail / Mensagem curta", phrases: ["Je vous écris afin de…", "N'hésitez pas à me contacter.", "Dans l'attente de votre réponse…"] },
  ],
  2: [
    { group: "Cortesia & Perguntas (Tâche 2)", phrases: ["Pourriez-vous me préciser… ?", "Est-il possible de… ?", "Quelles sont les conditions pour… ?", "J'aimerais savoir si…"] },
    { group: "Reagindo na interação", phrases: ["C'est entendu, merci beaucoup.", "Et concernant le tarif / les horaires… ?"] },
  ],
  3: [
    { group: "Introduzir & Estruturar", phrases: ["À mon avis…", "Il convient de souligner que…", "Tout d'abord… Ensuite… Enfin…"] },
    { group: "Contraste & Conclusão B2–C1", phrases: ["En revanche / Néanmoins…", "Bien que (+ subjonctif)…", "Pour conclure, je suis convaincu(e) que…"] },
  ],
};

function TcfConnectorsGuide({ tache }: { tache: 1 | 2 | 3 }) {
  const groups = CONNECTORS_BY_TACHE[tache];
  return (
    <details className="mt-3 rounded-2xl border border-outline-variant/70 bg-surface-container-low px-3.5 py-2.5">
      <summary className="cursor-pointer type-label-medium text-primary">
        Guia rápido de conectores e fórmulas B2–C1 (Tâche {tache})
      </summary>
      <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.group}>
            <p className="mb-1 type-label-small text-on-surface-variant">{g.group}</p>
            <div className="flex flex-wrap gap-1.5">
              {g.phrases.map((p) => (
                <Chip key={p}>{p}</Chip>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
