import { createClient, must } from "@/lib/queries";
import { hasEnvGeminiKey } from "@/lib/ai";
import type { AiProvider, AiSettingPublic } from "@/lib/types";
import { PageHeader } from "@/components/layout-parts";
import { AiSettingsClient } from "./ai-settings-client";

export const metadata = { title: "Configurações de IA" };

type RawRow = {
  id: string;
  provider: AiProvider;
  label: string;
  model: string;
  api_key: string | null;
  base_url: string | null;
  is_active: boolean;
  created_at: string;
};

function maskKey(key: string | null): { has_key: boolean; key_hint: string | null } {
  const clean = key?.trim() ?? "";
  if (!clean) return { has_key: false, key_hint: null };
  if (clean.length <= 8) return { has_key: true, key_hint: "••••" };
  return { has_key: true, key_hint: `${clean.slice(0, 4)}••••${clean.slice(-4)}` };
}

export default async function AiSettingsPage() {
  const supabase = await createClient();
  const rows = await supabase
    .from("ai_settings")
    .select("id,provider,label,model,api_key,base_url,is_active,created_at")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .then(must<RawRow[]>);

  // Nunca enviamos a API key completa para o navegador.
  const settings: AiSettingPublic[] = rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    label: r.label,
    model: r.model,
    base_url: r.base_url,
    is_active: r.is_active,
    created_at: r.created_at,
    ...maskKey(r.api_key),
  }));

  return (
    <>
      <PageHeader
        eyebrow="Inteligência Artificial"
        title="Configurações de IA"
        subtitle="Gerencie provedores, modelos e chaves de API usados na seção Material IA."
      />
      <AiSettingsClient settings={settings} hasEnvFallback={hasEnvGeminiKey()} />
    </>
  );
}
