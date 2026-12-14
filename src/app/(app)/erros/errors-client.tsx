"use client";

import { useState, useTransition } from "react";
import { deleteError, saveError, toggleErrorReviewed } from "@/app/actions";
import { ActionForm, Button, Dialog, IconButton, SelectField, TextField } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Chip, EmptyState } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import { ERROR_CATEGORY_LABEL } from "@/lib/labels";
import { speakFrench } from "@/lib/tts-client";
import type { ErrorCategory, ErrorDrillItem, ErrorEntry } from "@/lib/types";

const CATS = Object.entries(ERROR_CATEGORY_LABEL).map(([value, label]) => ({ value, label }));

export function ErrorsClient({ entries }: { entries: ErrorEntry[] }) {
  const [dlg, setDlg] = useState<{ open: boolean; draft: Partial<ErrorEntry>; key: number }>({ open: false, draft: {}, key: 0 });
  const [cat, setCat] = useState("");
  const [status, setStatus] = useState("pending");
  const [drillItems, setDrillItems] = useState<ErrorDrillItem[]>([]);
  const [drillAnswers, setDrillAnswers] = useState<number[]>([]);
  const [drillChecked, setDrillChecked] = useState(false);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);
  const openForm = (draft: Partial<ErrorEntry> = {}) => setDlg((d) => ({ open: true, draft, key: d.key + 1 }));
  const close = () => setDlg((d) => ({ ...d, open: false }));

  async function generateDrill() {
    setDrillError(null);
    setDrillLoading(true);
    setDrillChecked(false);
    try {
      const res = await fetch("/api/erros/drill", { method: "POST" });
      const data = (await res.json()) as { items?: ErrorDrillItem[]; error?: string };
      if (!res.ok || !data.items) {
        setDrillError(data.error ?? "Não foi possível gerar o treino.");
        return;
      }
      setDrillItems(data.items);
      setDrillAnswers(new Array(data.items.length).fill(-1));
    } catch {
      setDrillError("Erro de rede ao gerar revisão.");
    } finally {
      setDrillLoading(false);
    }
  }

  const filtered = entries.filter((e) => {
    if (cat && e.category !== cat) return false;
    if (status === "pending" && e.reviewed) return false;
    if (status === "reviewed" && !e.reviewed) return false;
    return true;
  });
  const pending = entries.filter((e) => !e.reviewed).length;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField name="f_cat" label="Categoria" defaultValue="" allowEmpty="Todas" options={CATS} onChange={setCat} />
        <SelectField
          name="f_status"
          label="Situação"
          defaultValue="pending"
          options={[
            { value: "pending", label: "A revisar" },
            { value: "reviewed", label: "Revisados" },
            { value: "all", label: "Todos" },
          ]}
          onChange={setStatus}
        />
      </div>
      <div className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-on-surface-variant type-body-medium tabular">
          {pending} a revisar · {entries.length} no total
        </p>
        <div className="flex flex-wrap gap-2">
          {entries.length > 0 && (
            <Button variant="tonal" icon="auto_awesome" disabled={drillLoading} onClick={generateDrill}>
              {drillLoading ? "Gerando treino…" : "Gerar revisão dos meus erros"}
            </Button>
          )}
          <Button icon="add" onClick={() => openForm()}>
            Novo erro
          </Button>
        </div>
      </div>

      {drillError && (
        <p role="alert" className="mb-3 rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {drillError}
        </p>
      )}

      {drillItems.length > 0 && (
        <section className="mb-5 rounded-[24px] bg-surface-container-lowest p-4 ring-1 ring-primary/30 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 pb-3">
            <div>
              <h2 className="type-title-medium">Oficina de revisão dos seus erros</h2>
              <p className="text-on-surface-variant type-body-small">
                Questões criadas pela IA em cima dos seus deslizes reais para fixar a forma correta.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrillItems([])}
              className="type-label-large text-on-surface-variant hover:text-on-surface"
            >
              Fechar
            </button>
          </div>
          {drillChecked && (
            <div className="mt-3 rounded-xl bg-primary-container px-4 py-2.5 text-on-primary-container type-title-small">
              Resultado: {drillItems.filter((it, i) => drillAnswers[i] === it.correct_index).length}/{drillItems.length} acertos
            </div>
          )}
          <ol className="mt-4 flex flex-col gap-4">
            {drillItems.map((it, idx) => {
              const chosen = drillAnswers[idx] ?? -1;
              return (
                <li key={it.id} className="rounded-2xl bg-surface-container-low p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Chip tone="primary">{idx + 1}</Chip>
                      <Chip>{ERROR_CATEGORY_LABEL[it.category]}</Chip>
                    </div>
                    {it.sentence && (
                      <button
                        type="button"
                        onClick={() => speakFrench(it.sentence, { rate: 0.92 })}
                        className="inline-flex items-center gap-1 text-primary type-label-medium hover:underline"
                      >
                        <Icon name="volume_up" size={16} />
                        Ouvir frase
                      </button>
                    )}
                  </div>
                  <p className="mt-2 type-body-small text-on-surface-variant">{it.prompt_pt}</p>
                  {it.sentence && <p className="mt-1 type-title-small">{it.sentence}</p>}
                  <div className="mt-2 grid gap-2">
                    {it.options.map((opt, oi) => {
                      const sel = chosen === oi;
                      const right = oi === it.correct_index;
                      let cls = "border-outline-variant bg-surface-container-lowest hover:bg-surface-container";
                      if (drillChecked) {
                        if (right) cls = "border-[#2e7d32] bg-[#d7ecd3] text-[#0f3a14]";
                        else if (sel) cls = "border-error bg-error-container text-on-error-container";
                      } else if (sel) {
                        cls = "border-primary bg-primary-container text-on-primary-container";
                      }
                      return (
                        <button
                          key={`${it.id}-${oi}`}
                          type="button"
                          disabled={drillChecked}
                          onClick={() => setDrillAnswers((prev) => prev.map((v, p) => (p === idx ? oi : v)))}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left type-body-medium ${cls}`}
                        >
                          <span className="type-label-large">{String.fromCharCode(65 + oi)})</span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                  {drillChecked && it.explanation_pt && (
                    <p className="mt-2 text-on-surface-variant type-body-small">{it.explanation_pt}</p>
                  )}
                </li>
              );
            })}
          </ol>
          {!drillChecked && (
            <div className="mt-4 flex justify-end">
              <Button
                icon="check"
                disabled={drillAnswers.some((a) => a === -1)}
                onClick={() => setDrillChecked(true)}
              >
                Corrigir revisão
              </Button>
            </div>
          )}
        </section>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={entries.length === 0 ? "spellcheck" : "task_alt"}
          title={entries.length === 0 ? "Seu caderno está vazio" : "Nada por aqui"}
          description={
            entries.length === 0
              ? "Anote os erros dos exercícios e das redações com a forma correta e a regra."
              : "Nenhum erro corresponde aos filtros atuais."
          }
          action={entries.length === 0 ? <Button onClick={() => openForm()}>Registrar primeiro erro</Button> : undefined}
        />
      ) : (
        <ul className="divide-y divide-outline-variant overflow-hidden rounded-[24px] bg-surface-container-lowest ring-1 ring-outline-variant/60">
          {filtered.map((e) => (
            <ErrorRow key={e.id} entry={e} onEdit={() => openForm(e)} />
          ))}
        </ul>
      )}

      <Dialog open={dlg.open} onClose={close} title={dlg.draft.id ? "Editar erro" : "Novo erro"}>
        <ActionForm key={dlg.key} action={saveError} onDone={close} onCancel={close}>
          {dlg.draft.id && <input type="hidden" name="id" value={dlg.draft.id} />}
          <SelectField
            name="category"
            label="Categoria"
            required
            defaultValue={dlg.draft.category ?? ("gramatica" as ErrorCategory)}
            options={CATS}
          />
          <TextField name="wrong" label="Erro (como escrevi/falei)" required defaultValue={dlg.draft.wrong} maxLength={500} />
          <TextField name="correct" label="Forma correta" required defaultValue={dlg.draft.correct} maxLength={500} />
          <TextField name="explanation" label="Explicação" type="textarea" rows={3} defaultValue={dlg.draft.explanation} />
        </ActionForm>
      </Dialog>
    </>
  );
}

function ErrorRow({ entry: e, onEdit }: { entry: ErrorEntry; onEdit: () => void }) {
  const [pending, start] = useTransition();
  return (
    <li className="flex items-start gap-2 px-2 py-3 sm:px-3">
      <button
        type="button"
        disabled={pending}
        aria-pressed={e.reviewed}
        aria-label={e.reviewed ? "Marcar como não revisado" : "Marcar como revisado"}
        title={e.reviewed ? "Revisado" : "Marcar como revisado"}
        onClick={() => start(async () => void (await toggleErrorReviewed(e.id, !e.reviewed)))}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-surface-container-high ${
          e.reviewed ? "text-primary" : "text-on-surface-variant"
        } ${pending ? "opacity-50" : ""}`}
      >
        <Icon name={e.reviewed ? "check_circle" : "radio_button_unchecked"} fill={e.reviewed} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Chip>{ERROR_CATEGORY_LABEL[e.category]}</Chip>
        </div>
        <p className="type-body-large text-error line-through decoration-1">{e.wrong}</p>
        <p className="type-body-large">{e.correct}</p>
        {e.explanation && <p className="mt-1 text-on-surface-variant type-body-small">{e.explanation}</p>}
      </div>
      <IconButton icon="edit" label="Editar" onClick={onEdit} />
      <ConfirmDelete action={deleteError} id={e.id} title="Excluir erro?" description={`“${e.wrong}” será removido do caderno.`} />
    </li>
  );
}

