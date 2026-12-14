"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { deleteWord, reviewWord, saveWord } from "@/app/actions";
import { ActionForm, Button, Dialog, IconButton, SelectField, TextField } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Chip, EmptyState } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import { GENDER_ARTICLE, GENDER_LABEL } from "@/lib/labels";
import { speakFrench } from "@/lib/tts-client";
import type { CefrLevel, VocabWord, WordGender } from "@/lib/types";

type SourceOption = { id: string; title: string; page_count: number; selected: boolean };

function spokenWordText(w: Pick<VocabWord, "word" | "gender">) {
  if (w.gender === "m" || w.gender === "f") {
    const startsVowel = /^[aeiouyàâäéèêëîïôöùûühœæ]/i.test(w.word.trim());
    if (startsVowel) return `l'${w.word}`;
    return `${w.gender === "m" ? "le" : "la"} ${w.word}`;
  }
  return w.word;
}

const GENDERS = (Object.keys(GENDER_LABEL) as WordGender[]).map((value) => ({
  value,
  label: value === "nenhum" ? "Sem gênero (verbo, adjetivo…)" : GENDER_LABEL[value],
}));

export function VocabularyClient({
  words: initialWords,
  sources,
  aiConfigured,
  now,
}: {
  words: VocabWord[];
  sources: SourceOption[];
  aiConfigured: boolean;
  now: string;
}) {
  const [words, setWords] = useState(initialWords);
  const [tab, setTab] = useState<"revisar" | "lista">("revisar");
  const [aiOpen, setAiOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const due = words.filter((w) => w.next_review_at <= now);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Seções do vocabulário" className="flex flex-1 border-b border-outline-variant">
          {(
            [
              ["revisar", `Revisão (${due.length})`],
              ["lista", `Palavras (${words.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`relative h-12 flex-1 type-title-small sm:flex-none sm:px-8 ${
                tab === id ? "text-primary" : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              {label}
              {tab === id && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-t bg-primary" />}
            </button>
          ))}
        </div>
        <Button variant="tonal" icon="auto_awesome" onClick={() => setAiOpen(true)}>
          Gerar de PDFs
        </Button>
      </div>

      {banner && (
        <div className="mb-4 flex items-center justify-between rounded-xl bg-secondary-container px-4 py-2.5 text-on-secondary-container type-body-medium">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="type-label-large underline">
            Fechar
          </button>
        </div>
      )}

      {tab === "revisar" ? (
        <Review due={due} total={words.length} onGoList={() => setTab("lista")} />
      ) : (
        <WordList words={words} now={now} />
      )}

      <GenerateVocabDialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        sources={sources}
        aiConfigured={aiConfigured}
        onGenerated={(added, skipped) => {
          if (added.length > 0) setWords((prev) => [...added, ...prev]);
          setBanner(
            added.length > 0
              ? `${added.length} ${added.length === 1 ? "palavra adicionada" : "palavras adicionadas"} ao vocabulário${skipped ? ` (${skipped} já existiam)` : ""}.`
              : "Todas as palavras extraídas já estavam no seu vocabulário.",
          );
          setAiOpen(false);
        }}
      />
    </>
  );
}

/* ───────── Revisão (flashcards + SM-2) ───────── */
function Review({ due, total, onGoList }: { due: VocabWord[]; total: number; onGoList: () => void }) {
  const [queue] = useState(due);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (total === 0) {
    return (
      <EmptyState
        icon="style"
        title="Nenhuma palavra cadastrada"
        description="Adicione palavras para começar a revisar com repetição espaçada."
        action={<Button onClick={onGoList}>Adicionar palavras</Button>}
      />
    );
  }
  if (index >= queue.length) {
    return (
      <EmptyState
        icon="task_alt"
        tone="success"
        title={queue.length === 0 ? "Nada para revisar agora" : "Revisão concluída"}
        description={
          queue.length === 0
            ? "As próximas palavras aparecerão conforme o intervalo de cada uma."
            : `Você revisou ${queue.length} ${queue.length === 1 ? "palavra" : "palavras"} nesta sessão.`
        }
      />
    );
  }

  const w = queue[index];
  const answer = (q: 0 | 3 | 4 | 5) =>
    start(async () => {
      const res = await reviewWord(w.id, q);
      if (!res?.ok) {
        setError(res?.message ?? "Não foi possível salvar a revisão.");
        return;
      }
      setError(null);
      setRevealed(false);
      setIndex((i) => i + 1);
    });

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-2 flex items-center justify-between type-label-large text-on-surface-variant tabular">
        <span>
          Cartão {index + 1} de {queue.length}
        </span>
        <span>{w.repetitions === 0 ? "Nova" : `Intervalo atual: ${w.interval_days} d`}</span>
      </div>
      <div className="flex min-h-72 flex-col items-center justify-center rounded-xl bg-surface-container px-6 py-8 text-center">
        <p className="type-label-large text-on-surface-variant">{GENDER_LABEL[w.gender] !== "—" ? GENDER_LABEL[w.gender] : "\u00a0"}</p>
        <p className="mt-2 type-display-small break-words">
          {GENDER_ARTICLE[w.gender] && <span className="text-on-surface-variant">{GENDER_ARTICLE[w.gender]} </span>}
          {w.word}
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Button variant="text" icon="volume_up" onClick={() => speakFrench(spokenWordText(w))}>
            Ouvir palavra
          </Button>
          {revealed && w.example && (
            <Button variant="text" icon="play_arrow" onClick={() => speakFrench(w.example!)}>
              Ouvir exemplo
            </Button>
          )}
        </div>
        {revealed ? (
          <div className="mt-6 border-t border-outline-variant pt-6">
            <p className="type-headline-small text-primary">{w.translation}</p>
            {w.example && <p className="mt-3 type-body-large italic text-on-surface-variant">{w.example}</p>}
          </div>
        ) : (
          <div className="mt-8">
            <Button variant="tonal" icon="visibility" onClick={() => setRevealed(true)}>
              Mostrar resposta
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {error}
        </p>
      )}
      {revealed && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button variant="outlined" disabled={pending} onClick={() => answer(0)}>
            Errei
          </Button>
          <Button variant="outlined" disabled={pending} onClick={() => answer(3)}>
            Difícil
          </Button>
          <Button variant="tonal" disabled={pending} onClick={() => answer(4)}>
            Bom
          </Button>
          <Button disabled={pending} onClick={() => answer(5)}>
            Fácil
          </Button>
        </div>
      )}
    </div>
  );
}

/* ───────── Lista ───────── */
const PAGE_SIZES = [10, 20, 50] as const;

function WordList({ words, now }: { words: VocabWord[]; now: string }) {
  const [dlg, setDlg] = useState<{ open: boolean; draft: Partial<VocabWord>; key: number }>({ open: false, draft: {}, key: 0 });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const openForm = (draft: Partial<VocabWord> = {}) => setDlg((d) => ({ open: true, draft, key: d.key + 1 }));
  const close = () => setDlg((d) => ({ ...d, open: false }));
  const shown = words.filter((w) => {
    const t = q.trim().toLowerCase();
    return !t || w.word.toLowerCase().includes(t) || w.translation.toLowerCase().includes(t);
  });

  const totalPages = Math.max(1, Math.ceil(shown.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * pageSize;
  const paginated = shown.slice(startIdx, startIdx + pageSize);

  function play(id: string, text: string) {
    setSpeakingId(id);
    speakFrench(text, { rate: 0.9, onEnd: () => setSpeakingId((cur) => (cur === id ? null : cur)) });
  }

  return (
    <>
      <div className="mb-4 flex items-start gap-3">
        <div className="flex-1">
          <md-outlined-text-field
            label="Buscar palavra ou tradução"
            value={q}
            onInput={(e: React.FormEvent<HTMLElement>) => {
              setQ((e.target as HTMLInputElement).value);
              setPage(1);
            }}
          />
        </div>
        <div className="pt-1.5">
          <Button icon="add" onClick={() => openForm()}>
            Nova palavra
          </Button>
        </div>
      </div>

      {words.length === 0 ? (
        <EmptyState icon="translate" title="Vocabulário vazio" description="Cadastre palavra, gênero, tradução e um exemplo." />
      ) : shown.length === 0 ? (
        <EmptyState icon="search_off" title="Nenhuma palavra encontrada" />
      ) : (
        <>
          <PaginationBar
            startIdx={startIdx}
            pageSize={pageSize}
            total={shown.length}
            currentPage={currentPage}
            totalPages={totalPages}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            onPage={setPage}
            className="mb-3"
          />
          <ul className="divide-y divide-outline-variant overflow-hidden rounded-[24px] bg-surface-container-lowest ring-1 ring-outline-variant/60">
            {paginated.map((w) => (
            <li key={w.id} className="flex items-start gap-2 px-4 py-3">
              <button
                type="button"
                aria-label={`Ouvir pronúncia de ${w.word}`}
                title="Ouvir pronúncia"
                onClick={() => play(w.id, spokenWordText(w))}
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-container-high ${
                  speakingId === w.id ? "bg-primary-container text-on-primary-container" : "text-primary"
                }`}
              >
                <Icon name={speakingId === w.id ? "graphic_eq" : "play_arrow"} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 type-title-medium">
                  {GENDER_ARTICLE[w.gender] && <span className="text-on-surface-variant">{GENDER_ARTICLE[w.gender]}</span>}
                  {w.word}
                  <span className="type-body-medium font-normal text-on-surface-variant">— {w.translation}</span>
                </p>
                {w.example && (
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 type-body-small italic text-on-surface-variant">
                    <span>{w.example}</span>
                    <button
                      type="button"
                      aria-label={`Ouvir frase de exemplo: ${w.example}`}
                      onClick={() => play(`${w.id}-ex`, w.example!)}
                      className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 not-italic text-primary type-label-small hover:bg-surface-container"
                    >
                      <Icon name="volume_up" size={14} />
                      frase
                    </button>
                  </p>
                )}
                <div className="mt-1 flex gap-2">
                  {w.next_review_at <= now ? (
                    <Chip tone="warn">Para revisar</Chip>
                  ) : (
                    <Chip>
                      <Icon name="schedule" size={14} />
                      &nbsp;{w.interval_days} d
                    </Chip>
                  )}
                </div>
              </div>
              <IconButton icon="edit" label="Editar" onClick={() => openForm(w)} />
              <ConfirmDelete action={deleteWord} id={w.id} title="Excluir palavra?" description={`“${w.word}” será removida.`} />
            </li>
          ))}
          </ul>

          <PaginationBar
            startIdx={startIdx}
            pageSize={pageSize}
            total={shown.length}
            currentPage={currentPage}
            totalPages={totalPages}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            onPage={setPage}
            className="mt-4"
          />
        </>
      )}

      <Dialog open={dlg.open} onClose={close} title={dlg.draft.id ? "Editar palavra" : "Nova palavra"}>
        <ActionForm key={dlg.key} action={saveWord} onDone={close} onCancel={close}>
          {dlg.draft.id && <input type="hidden" name="id" value={dlg.draft.id} />}
          <TextField name="word" label="Palavra (sem artigo)" required defaultValue={dlg.draft.word} maxLength={120} />
          <SelectField name="gender" label="Gênero" required defaultValue={dlg.draft.gender ?? "nenhum"} options={GENDERS} />
          <TextField name="translation" label="Tradução" required defaultValue={dlg.draft.translation} maxLength={200} />
          <TextField name="example" label="Exemplo" type="textarea" rows={2} defaultValue={dlg.draft.example} />
        </ActionForm>
      </Dialog>
    </>
  );
}

function PaginationBar({
  startIdx,
  pageSize,
  total,
  currentPage,
  totalPages,
  onPageSize,
  onPage,
  className = "",
}: {
  startIdx: number;
  pageSize: number;
  total: number;
  currentPage: number;
  totalPages: number;
  onPageSize: (size: number) => void;
  onPage: (next: number) => void;
  className?: string;
}) {
  return (
    <nav
      aria-label="Paginação do vocabulário"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-container-low px-4 py-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-on-surface-variant type-body-small tabular">
          Mostrando {startIdx + 1}–{Math.min(startIdx + pageSize, total)} de {total} palavras
        </span>
        <label className="flex items-center gap-1.5 text-on-surface-variant type-label-small">
          <span>Por página:</span>
          <select
            aria-label="Palavras por página"
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="h-8 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 type-label-medium text-on-surface"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="text"
          icon="chevron_left"
          disabled={currentPage <= 1}
          onClick={() => onPage(Math.max(1, currentPage - 1))}
        >
          Anterior
        </Button>
        <span className="type-label-medium tabular">
          Página {currentPage} de {totalPages}
        </span>
        <Button
          variant="text"
          icon="chevron_right"
          disabled={currentPage >= totalPages}
          onClick={() => onPage(Math.min(totalPages, currentPage + 1))}
        >
          Próxima
        </Button>
      </div>
    </nav>
  );
}

function GenerateVocabDialog({
  open,
  onClose,
  sources,
  aiConfigured,
  onGenerated,
}: {
  open: boolean;
  onClose: () => void;
  sources: SourceOption[];
  aiConfigured: boolean;
  onGenerated: (added: VocabWord[], skipped: number) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    sources.filter((s) => s.selected).map((s) => s.id),
  );
  const [level, setLevel] = useState<CefrLevel>("A2");
  const [count, setCount] = useState("10");
  const [pageStart, setPageStart] = useState("");
  const [pageEnd, setPageEnd] = useState("");
  const [topic, setTopic] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleSource(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/vocabulario/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceIds: selectedIds,
          level,
          count: Number(count) || 10,
          topic: topic.trim() || undefined,
          pageStart: pageStart ? Number(pageStart) : undefined,
          pageEnd: pageEnd ? Number(pageEnd) : undefined,
        }),
      });
      const data = (await res.json()) as { added?: VocabWord[]; skipped?: number; error?: string };
      if (!res.ok || !data.added) {
        setError(data.error ?? "Não foi possível gerar vocabulário.");
        return;
      }
      onGenerated(data.added, data.skipped ?? 0);
    } catch {
      setError("Erro de rede ao gerar vocabulário.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Gerar vocabulário dos PDFs">
      {sources.length === 0 ? (
        <div className="flex flex-col gap-4">
          <p className="text-on-surface-variant type-body-medium">
            Você ainda não enviou nenhum PDF. Envie seus materiais em <strong>Material IA</strong> primeiro.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={onClose}>
              Fechar
            </Button>
            <Link href="/material-ia">
              <Button icon="upload_file">Ir para Material IA</Button>
            </Link>
          </div>
        </div>
      ) : !aiConfigured ? (
        <div className="flex flex-col gap-4">
          <p className="text-on-surface-variant type-body-medium">
            Nenhuma IA configurada no momento. Cadastre e ative um provedor em <strong>Configurar IAs</strong>.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={onClose}>
              Fechar
            </Button>
            <Link href="/configuracoes-ia">
              <Button icon="psychology">Configurar IAs</Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <p className="mb-1.5 type-label-medium text-on-surface-variant">PDFs de referência</p>
            <div className="flex max-h-36 flex-col gap-1 overflow-y-auto rounded-xl border border-outline-variant p-2">
              {sources.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-container">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(s.id)}
                    onChange={() => toggleSource(s.id)}
                    className="h-4 w-4 accent-[#1F4FA0]"
                  />
                  <span className="flex-1 truncate type-body-medium">{s.title}</span>
                  <span className="text-on-surface-variant type-body-small tabular">{s.page_count} pág.</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Nível</span>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as CefrLevel)}
                className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium"
              >
                {(["A1", "A2", "B1", "B2"] as CefrLevel[]).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Quantidade</span>
              <input
                type="number"
                min={5}
                max={25}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Pág. inicial (opcional)</span>
              <input
                type="number"
                min={1}
                value={pageStart}
                onChange={(e) => setPageStart(e.target.value)}
                placeholder="1"
                className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="type-label-medium text-on-surface-variant">Pág. final (opcional)</span>
              <input
                type="number"
                min={1}
                value={pageEnd}
                onChange={(e) => setPageEnd(e.target.value)}
                placeholder="Fim"
                className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium tabular"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="type-label-medium text-on-surface-variant">Tema / capítulo (opcional)</span>
            <input
              type="text"
              maxLength={200}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Ex.: conectivos, trabalho, moradia, verbos de opinião…"
              className="h-10 rounded-xl border border-outline bg-transparent px-3 type-body-medium"
            />
          </label>

          {loading && (
            <div role="status" className="flex flex-col gap-2 rounded-xl bg-surface-container p-3">
              <div className="flex items-center gap-2.5">
                <md-circular-progress indeterminate style={{ ["--md-circular-progress-size" as string]: "20px" }} />
                <span className="type-body-small text-primary">Extraindo palavras e exemplos dos PDFs…</span>
              </div>
              <md-linear-progress indeterminate style={{ width: "100%" }} />
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={onClose} disabled={loading}>
              Cancelar
            </Button>
            <Button type="submit" icon="auto_awesome" disabled={loading || selectedIds.length === 0}>
              {loading ? "Gerando…" : "Gerar palavras"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

