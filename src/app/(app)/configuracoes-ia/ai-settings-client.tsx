"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { activateAiSetting, deleteAiSetting, saveAiSetting, testAiSettingConnection } from "@/app/actions";
import { ActionForm, Button, CheckboxField, Dialog, IconButton, SelectField, TextField } from "@/components/ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Chip, EmptyState, SectionTitle, Surface } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import type { AiProvider, AiSettingPublic } from "@/lib/types";

const PROVIDERS: { value: AiProvider; label: string; defaultModel: string; models: string[]; defaultUrl?: string }[] = [
  {
    value: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  },
  {
    value: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
  },
  {
    value: "anthropic",
    label: "Anthropic Claude",
    defaultModel: "claude-sonnet-4-20250514",
    models: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
  },
  {
    value: "openai_compatible",
    label: "Compatível com OpenAI (Grok / Groq / OpenRouter / Ollama)",
    defaultModel: "grok-3-mini",
    models: ["grok-3-mini", "grok-3", "llama-3.3-70b-versatile", "qwen2.5:14b"],
    defaultUrl: "https://api.x.ai/v1",
  },
];

const PROVIDER_NAME: Record<AiProvider, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  openai_compatible: "Compatível OpenAI",
};

export function AiSettingsClient({
  settings,
  hasEnvFallback,
}: {
  settings: AiSettingPublic[];
  hasEnvFallback: boolean;
}) {
  const [dlg, setDlg] = useState<{ open: boolean; draft: Partial<AiSettingPublic>; key: number }>({
    open: false,
    draft: {},
    key: 0,
  });
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const active = settings.find((s) => s.is_active);
  const openForm = (draft: Partial<AiSettingPublic> = {}) => setDlg((d) => ({ open: true, draft, key: d.key + 1 }));
  const close = () => setDlg((d) => ({ ...d, open: false }));

  function handleActivate(id: string) {
    setTestResult(null);
    startTransition(async () => {
      await activateAiSetting(id);
    });
  }

  function handleTest(id: string) {
    setTestResult(null);
    startTransition(async () => {
      const res = await testAiSettingConnection(id);
      setTestResult({
        id,
        ok: Boolean(res?.ok),
        message: res?.message ?? (res?.ok ? "Conexão OK." : "Falha na conexão."),
      });
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Resumo da IA ativa */}
      <Surface tone="container" className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Icon name="psychology" size={28} className="mt-0.5 text-primary" />
          <div>
            <p className="text-on-surface-variant type-label-medium">Provedor ativo no momento</p>
            {active ? (
              <>
                <p className="type-title-large">{active.label}</p>
                <p className="text-on-surface-variant type-body-small">
                  {PROVIDER_NAME[active.provider]} · modelo <code>{active.model}</code>
                </p>
              </>
            ) : hasEnvFallback ? (
              <>
                <p className="type-title-large">Gemini (variável de ambiente)</p>
                <p className="text-on-surface-variant type-body-small">
                  Usando <code>GEMINI_API_KEY</code> do servidor com modelo <code>gemini-2.5-flash</code>.
                </p>
              </>
            ) : (
              <>
                <p className="type-title-large">Nenhuma IA configurada</p>
                <p className="text-on-surface-variant type-body-small">
                  Adicione um provedor abaixo para gerar planos e conversar com seus PDFs em Material IA.
                </p>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/material-ia">
            <Button variant="outlined" icon="auto_awesome">
              Ir para Material IA
            </Button>
          </Link>
          <Button icon="add" onClick={() => openForm()}>
            Adicionar provedor
          </Button>
        </div>
      </Surface>

      {/* Lista de provedores */}
      <section>
        <SectionTitle>Provedores salvos</SectionTitle>
        {settings.length === 0 ? (
          <EmptyState
            icon="tune"
            title="Nenhum provedor salvo"
            description="Cadastre sua chave do Google Gemini, OpenAI, Anthropic Claude ou um endpoint compatível (Groq, Ollama, OpenRouter)."
            action={<Button icon="add" onClick={() => openForm()}>Adicionar provedor</Button>}
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {settings.map((s) => (
              <li
                key={s.id}
                className={`rounded-[24px] bg-surface-container-lowest p-4 ring-1 ${
                  s.is_active ? "ring-primary" : "ring-outline-variant/60"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="type-title-medium">{s.label}</p>
                      <Chip>{PROVIDER_NAME[s.provider]}</Chip>
                      {s.is_active && <Chip tone="primary">Ativo</Chip>}
                    </div>
                    <p className="mt-1 text-on-surface-variant type-body-small">
                      Modelo: <code>{s.model}</code>
                      {s.key_hint ? ` · Chave: ${s.key_hint}` : " · Sem chave"}
                      {s.base_url && ` · URL: ${s.base_url}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {!s.is_active && (
                      <Button variant="tonal" disabled={pending} onClick={() => handleActivate(s.id)}>
                        Ativar
                      </Button>
                    )}
                    <Button variant="text" icon="bolt" disabled={pending} onClick={() => handleTest(s.id)}>
                      Testar
                    </Button>
                    <IconButton icon="edit" label="Editar provedor" onClick={() => openForm(s)} />
                    <ConfirmDelete
                      action={deleteAiSetting}
                      id={s.id}
                      title="Remover provedor?"
                      description={`“${s.label}” será removido das suas configurações.`}
                    />
                  </div>
                </div>

                {testResult && testResult.id === s.id && (
                  <p
                    role="status"
                    className={`mt-3 rounded-xl px-3 py-2 type-body-small ${
                      testResult.ok
                        ? "bg-secondary-container text-on-secondary-container"
                        : "bg-error-container text-on-error-container"
                    }`}
                  >
                    {testResult.message}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={dlg.open}
        onClose={close}
        title={dlg.draft.id ? "Editar provedor de IA" : "Adicionar provedor de IA"}
      >
        <AiSettingForm key={dlg.key} draft={dlg.draft} onDone={close} />
      </Dialog>
    </div>
  );
}

function AiSettingForm({ draft, onDone }: { draft: Partial<AiSettingPublic>; onDone: () => void }) {
  const initialProvider = draft.provider ?? "gemini";
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [model, setModel] = useState(draft.model ?? PROVIDERS[0].defaultModel);
  const [baseUrl, setBaseUrl] = useState(draft.base_url ?? "");

  const meta = PROVIDERS.find((p) => p.value === provider) ?? PROVIDERS[0];

  function handleProviderChange(next: string) {
    const p = next as AiProvider;
    setProvider(p);
    const nextMeta = PROVIDERS.find((item) => item.value === p) ?? PROVIDERS[0];
    setModel(nextMeta.defaultModel);
    setBaseUrl(nextMeta.defaultUrl ?? "");
  }

  return (
    <ActionForm action={saveAiSetting} onDone={onDone} onCancel={onDone} submitLabel="Salvar">
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      <SelectField
        name="provider"
        label="Provedor"
        required
        defaultValue={provider}
        options={PROVIDERS.map((p) => ({ value: p.value, label: p.label }))}
        onChange={handleProviderChange}
      />
      <TextField
        name="label"
        label="Nome de identificação"
        required
        maxLength={80}
        defaultValue={draft.label ?? meta.label}
      />
      <div key={`${provider}-${model}`}>
        <TextField
          name="model"
          label="Modelo"
          required
          maxLength={120}
          defaultValue={model}
          supporting={`Sugestões: ${meta.models.join(", ")}`}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {meta.models.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModel(m)}
            className={`rounded-full border px-2.5 py-1 type-label-small ${
              model === m
                ? "border-primary bg-primary-container text-on-primary-container"
                : "border-outline-variant hover:bg-surface-container"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {provider === "openai_compatible" && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[
              { name: "Grok (xAI)", url: "https://api.x.ai/v1", model: "grok-3-mini" },
              { name: "Groq", url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
              { name: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "google/gemini-2.5-flash" },
              { name: "Ollama local", url: "http://localhost:11434/v1", model: "qwen2.5:14b" },
            ].map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setBaseUrl(preset.url);
                  setModel(preset.model);
                }}
                className={`rounded-full border px-2.5 py-1 type-label-small ${
                  baseUrl === preset.url
                    ? "border-primary bg-primary-container text-on-primary-container"
                    : "border-outline-variant hover:bg-surface-container"
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
          <div key={baseUrl}>
            <TextField
              name="base_url"
              label="URL base da API"
              required
              defaultValue={baseUrl}
              placeholder="https://api.x.ai/v1 ou https://api.groq.com/openai/v1"
            />
          </div>
        </div>
      )}

      <TextField
        name="api_key"
        label={draft.id ? "Nova API Key (opcional)" : "API Key"}
        type="password"
        required={!draft.id && provider !== "openai_compatible"}
        supporting={
          draft.id && draft.has_key
            ? `Chave atual (${draft.key_hint}) será mantida se deixar em branco.`
            : provider === "openai_compatible"
              ? "Opcional para servidores locais como Ollama."
              : "Sua chave fica salva de forma privada no seu banco."
        }
      />

      <CheckboxField name="is_active" label="Definir como IA ativa" defaultChecked={draft.is_active ?? true} />
    </ActionForm>
  );
}
