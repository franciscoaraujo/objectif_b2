import { createClient } from "@/lib/supabase/server";
import { nclcForScore } from "./tcf-scale";
import type {
  AiProvider,
  CefrLevel,
  CoContent,
  EeContent,
  EeEvaluation,
  EoContent,
  ErrorCategory,
  ErrorDrillItem,
  ErrorEntry,
  ExerciseMode,
  QcmContent,
  Skill,
  StudyAiPlanData,
  StudySource,
  TcfEvalCriterion,
  TcfSimAudioItem,
  TcfSimEvalResult,
  TcfSimInterviewTurn,
  TcfSimReadItem,
  TcfSimSpeakTask,
  TcfSimWriteTask,
  WordGender,
} from "./types";

const MAX_CONTEXT_CHARS = 180_000;

export type ResolvedAiConfig = {
  provider: AiProvider;
  label: string;
  model: string;
  apiKey: string;
  baseUrl?: string | null;
  source: "database" | "env";
};

export const AI_PROVIDER_META: Record<
  AiProvider,
  { name: string; defaultModel: string; models: string[]; defaultBaseUrl?: string; keyOptional?: boolean }
> = {
  gemini: {
    name: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  },
  openai: {
    name: "OpenAI",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
  },
  anthropic: {
    name: "Anthropic Claude",
    defaultModel: "claude-sonnet-4-20250514",
    models: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
  },
  openai_compatible: {
    name: "Compatível com OpenAI (Ollama / Groq / OpenRouter)",
    defaultModel: "llama-3.3-70b-versatile",
    models: ["llama-3.3-70b-versatile", "qwen2.5:14b", "deepseek-chat"],
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    keyOptional: true,
  },
};

export function hasEnvGeminiKey() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/** Busca a IA ativa do usuário no Supabase, ou usa GEMINI_API_KEY do ambiente como fallback. */
export async function resolveActiveAiConfig(): Promise<ResolvedAiConfig | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_settings")
    .select("provider,label,model,api_key,base_url")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle<{
      provider: AiProvider;
      label: string;
      model: string;
      api_key: string | null;
      base_url: string | null;
    }>();

  if (data) {
    return {
      provider: data.provider,
      label: data.label,
      model: data.model,
      apiKey: (data.api_key ?? "").trim(),
      baseUrl: data.base_url,
      source: "database",
    };
  }

  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey) {
    return {
      provider: "gemini",
      label: "Gemini (variável de ambiente)",
      model: "gemini-2.5-flash",
      apiKey: envKey,
      source: "env",
    };
  }

  return null;
}

/** Monta o bloco de contexto com os textos extraídos dos PDFs selecionados (com recorte opcional de páginas). */
function buildSourcesContext(
  sources: Pick<StudySource, "title" | "page_count" | "extracted_text" | "pages_json">[],
  pageRange?: { start?: number; end?: number },
): string {
  const perSourceLimit = Math.max(12_000, Math.floor(MAX_CONTEXT_CHARS / Math.max(1, sources.length)));
  return sources
    .map((s, i) => {
      let body = s.extracted_text;
      let rangeLabel = `${s.page_count} páginas`;

      if (Array.isArray(s.pages_json) && s.pages_json.length > 0 && (pageRange?.start || pageRange?.end)) {
        const startIdx = Math.max(0, (pageRange.start ?? 1) - 1);
        const endIdx = Math.min(s.pages_json.length, pageRange.end ?? s.pages_json.length);
        if (startIdx < endIdx) {
          body = s.pages_json
            .slice(startIdx, endIdx)
            .map((p, idx) => `[Pág. ${startIdx + idx + 1}]\n${p}`)
            .join("\n\n");
          rangeLabel = `páginas ${startIdx + 1}–${endIdx} de ${s.page_count}`;
        }
      }

      const text = body.slice(0, perSourceLimit);
      const truncated = body.length > perSourceLimit ? "\n[... conteúdo restante omitido por limite de contexto ...]" : "";
      return `=== FONTE ${i + 1}: ${s.title} (${rangeLabel}) ===\n${text}${truncated}`;
    })
    .join("\n\n");
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fence ? fence[1].trim() : trimmed;
}

async function callGemini(cfg: ResolvedAiConfig, prompt: string, jsonMode: boolean): Promise<string> {
  if (!cfg.apiKey) throw new Error("Chave da API do Gemini não configurada.");
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: jsonMode ? 0.3 : 0.4,
          ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 400 || res.status === 403) throw new Error("Chave Gemini inválida ou sem permissão.");
    if (res.status === 429) throw new Error("Limite de requisições do Gemini atingido. Aguarde e tente novamente.");
    throw new Error(`Erro Gemini (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error("O Gemini não retornou resposta.");
  return text;
}

async function callOpenAI(cfg: ResolvedAiConfig, prompt: string, jsonMode: boolean): Promise<string> {
  const base = (cfg.baseUrl?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  else if (cfg.provider === "openai") throw new Error("Chave da API OpenAI não configurada.");

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: cfg.model,
      temperature: jsonMode ? 0.3 : 0.4,
      ...(jsonMode && cfg.provider === "openai" ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) throw new Error("Chave de API inválida ou sem permissão.");
    if (res.status === 429) throw new Error("Limite de requisições atingido. Aguarde e tente novamente.");
    throw new Error(`Erro no provedor (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("A IA não retornou resposta.");
  return text;
}

async function callAnthropic(cfg: ResolvedAiConfig, prompt: string): Promise<string> {
  if (!cfg.apiKey) throw new Error("Chave da API Anthropic não configurada.");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) throw new Error("Chave Anthropic inválida ou sem permissão.");
    if (res.status === 429) throw new Error("Limite de requisições da Anthropic atingido. Aguarde e tente novamente.");
    throw new Error(`Erro Anthropic (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = data.content?.map((c) => c.text ?? "").join("").trim();
  if (!text) throw new Error("O Claude não retornou resposta.");
  return text;
}

async function runPrompt(prompt: string, jsonMode = false, explicitConfig?: ResolvedAiConfig): Promise<string> {
  const cfg = explicitConfig ?? (await resolveActiveAiConfig());
  if (!cfg) {
    throw new Error(
      "Nenhuma IA configurada. Acesse Configurações de IA para cadastrar e ativar um provedor (Gemini, OpenAI, Claude ou compatível).",
    );
  }
  switch (cfg.provider) {
    case "gemini":
      return callGemini(cfg, prompt, jsonMode);
    case "openai":
    case "openai_compatible":
      return callOpenAI(cfg, prompt, jsonMode);
    case "anthropic":
      return callAnthropic(cfg, prompt);
  }
}

export async function testAiConfig(cfg: ResolvedAiConfig): Promise<string> {
  return runPrompt("Responda apenas com: OK", false, cfg);
}

export async function generateStudyPlanFromSources(args: {
  sources: Pick<StudySource, "title" | "page_count" | "extracted_text">[];
  goal: string;
  weeks: number;
  hoursPerWeek: number;
}): Promise<StudyAiPlanData> {
  const context = buildSourcesContext(args.sources);

  const prompt = `Você é um tutor especialista em preparação para o TCF Canada (meta B2 / NCLC 7+ em CO, CE, EE e EO).
Com base EXCLUSIVAMENTE nos materiais em PDF abaixo, crie um plano de estudos prático e estruturado em português do Brasil.

Objetivo do aluno: ${args.goal}
Duração desejada: ${args.weeks} semana(s), com cerca de ${args.hoursPerWeek} horas por semana.

Retorne APENAS um JSON válido com esta estrutura exata:
{
  "summary": "Resumo direto de como os PDFs serão usados nesse plano (2 a 3 frases).",
  "key_topics": ["Tópico 1 encontrado nos PDFs", "Tópico 2", "..."],
  "steps": [
    {
      "week_label": "Semana 1",
      "topic": "Nome curto do tema do PDF",
      "skill": "grammaire",
      "duration_min": 60,
      "activity": "Descrição concreta do que estudar/praticar usando o material",
      "source_ref": "Nome do PDF e capítulo/seção aproximada"
    }
  ],
  "tcf_tips": ["Dica prática ligando o conteúdo dos PDFs à prova do TCF Canada"]
}

Regras:
- O campo "skill" DEVE ser exatamente um destes valores: "grammaire", "vocabulaire", "CO", "CE", "EE", "EO".
- "duration_min" deve ser um inteiro entre 15 e 180.
- Gere entre 4 e 12 etapas ("steps") bem distribuídas ao longo das ${args.weeks} semanas.
- Cite termos em francês do próprio material sempre que útil.

${context}`;

  const raw = await runPrompt(prompt, true);
  const parsed = JSON.parse(extractJsonBlock(raw)) as Partial<StudyAiPlanData>;
  const validSkills = new Set(["grammaire", "vocabulaire", "CO", "CE", "EE", "EO"]);

  return {
    summary: typeof parsed.summary === "string" ? parsed.summary : "Plano gerado a partir das fontes selecionadas.",
    key_topics: Array.isArray(parsed.key_topics) ? parsed.key_topics.slice(0, 12).map(String) : [],
    steps: Array.isArray(parsed.steps)
      ? parsed.steps.slice(0, 16).map((s) => ({
          week_label: String(s?.week_label ?? "Etapa"),
          topic: String(s?.topic ?? "Estudo dirigido"),
          skill: (validSkills.has(String(s?.skill)) ? s.skill : "grammaire") as StudyAiPlanData["steps"][number]["skill"],
          duration_min: Math.min(180, Math.max(15, Number(s?.duration_min) || 45)),
          activity: String(s?.activity ?? ""),
          source_ref: String(s?.source_ref ?? args.sources[0]?.title ?? ""),
        }))
      : [],
    tcf_tips: Array.isArray(parsed.tcf_tips) ? parsed.tcf_tips.slice(0, 6).map(String) : [],
  };
}

export async function askSourcesWithAI(args: {
  sources: Pick<StudySource, "title" | "page_count" | "extracted_text" | "pages_json">[];
  question: string;
  history: { role: "user" | "assistant"; content: string }[];
}): Promise<string> {
  const context = buildSourcesContext(args.sources);
  const recentHistory = args.history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "Aluno" : "Tutor"}: ${m.content}`)
    .join("\n");

  const prompt = `Você é o assistente de estudos do Objectif B2 (preparação para o TCF Canada), funcionando como um caderno de estudos estilo NotebookLM.
Responda em português do Brasil, de forma clara, objetiva e didática, usando como base os materiais em PDF fornecidos abaixo.
Sempre que citar uma regra, exemplo ou exercício, mencione de qual PDF veio. Se a resposta não estiver nos PDFs, avise claramente antes de complementar.

${recentHistory ? `Histórico recente da conversa:\n${recentHistory}\n\n` : ""}Pergunta atual do aluno: ${args.question}

${context}`;

  return runPrompt(prompt, false);
}

const VALID_GENDERS = new Set<WordGender>(["m", "f", "m_f", "nenhum"]);
const VALID_ERROR_CATS = new Set<ErrorCategory>([
  "gramatica",
  "conjugacao",
  "vocabulario",
  "ortografia",
  "preposicao",
  "pronuncia",
  "compreensao",
  "outro",
]);

function normalizeVocab(raw: unknown, maxItems = 8): { word: string; gender: WordGender; translation: string; example?: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, maxItems)
    .map((v: Record<string, unknown>) => ({
      word: String(v?.word ?? "").trim(),
      gender: (VALID_GENDERS.has(String(v?.gender) as WordGender) ? v.gender : "nenhum") as WordGender,
      translation: String(v?.translation ?? "").trim(),
      example: v?.example ? String(v.example).trim() : undefined,
    }))
    .filter((v) => v.word && v.translation);
}

export async function generateVocabularyFromSources(args: {
  sources: Pick<StudySource, "title" | "page_count" | "extracted_text" | "pages_json">[];
  level: CefrLevel;
  count: number;
  topic?: string;
  pageStart?: number;
  pageEnd?: number;
}): Promise<{ word: string; gender: WordGender; translation: string; example?: string }[]> {
  const context = buildSourcesContext(args.sources, { start: args.pageStart, end: args.pageEnd });
  const topicLine = args.topic?.trim() ? `Foco / tema desejado: ${args.topic.trim()}` : "";

  const prompt = `Você é professor de francês (FLE) preparando um aluno brasileiro para o TCF Canada.
Extraia e gere exatamente ${args.count} palavras ou expressões úteis em francês (nível-alvo ${args.level}) presentes nos materiais em PDF abaixo.
${topicLine}

Retorne APENAS um JSON válido com esta estrutura:
{
  "vocabulary": [
    {
      "word": "substantivo sem artigo, ou verbo no infinitivo, ou expressão curta",
      "gender": "m",
      "translation": "tradução direta em português",
      "example": "frase curta e natural em francês usando a palavra"
    }
  ]
}

Regras:
- "gender" DEVE ser exatamente um destes valores: "m" (masculino), "f" (feminino), "m_f" (ambos), "nenhum" (verbos, adjetivos, advérbios, expressões).
- Para substantivos, NÃO inclua "le", "la", "un", "une" no campo "word" (o app exibe o artigo automaticamente pelo campo "gender").
- Priorize vocabulário realmente útil para compreensão e produção no TCF Canada.

${context}`;

  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
  return normalizeVocab(parsed.vocabulary, Math.min(25, Math.max(5, args.count)));
}

export async function generateExerciseSet(args: {
  sources: Pick<StudySource, "title" | "page_count" | "extracted_text" | "pages_json">[];
  mode: ExerciseMode;
  level: CefrLevel;
  skill: Skill;
  count: number;
  tache?: 1 | 2 | 3;
  focus?: string;
  pageStart?: number;
  pageEnd?: number;
}): Promise<{ title: string; content: QcmContent | CoContent | EeContent | EoContent }> {
  const context = buildSourcesContext(args.sources, { start: args.pageStart, end: args.pageEnd });
  const focusLine = args.focus?.trim() ? `Foco específico pedido pelo aluno: ${args.focus.trim()}` : "";

  if (args.mode === "qcm") {
    const prompt = `Você é examinador oficial do TCF Canada e professor de francês (FLE).
Crie uma bateria de ${args.count} questões de múltipla escolha (QCM, 4 opções A–D) no nível ${args.level}, habilidade "${args.skill}", baseadas EXCLUSIVAMENTE no conteúdo dos PDFs abaixo.
${focusLine}

Retorne APENAS um JSON válido com esta estrutura:
{
  "title": "Título curto da bateria em português (máx. 70 chars)",
  "instructions": "Instrução breve ao aluno em português",
  "questions": [
    {
      "id": "q1",
      "passage": "Frase ou pequeno texto em francês quando necessário (ou string vazia)",
      "question": "Pergunta clara em francês (ou português para nível A1 se didático)",
      "options": ["Opção A", "Opção B", "Opção C", "Opção D"],
      "correct_index": 0,
      "explanation": "Explicação em português de por que a opção correta está certa e o erro das demais.",
      "source_ref": "Nome do PDF e página/tema"
    }
  ],
  "vocabulary": [
    { "word": "mot sans article", "gender": "m", "translation": "tradução em português", "example": "Frase curta em francês" }
  ]
}
Regras: "options" deve ter exatamente 4 itens; "correct_index" entre 0 e 3; "gender" em ["m","f","m_f","nenhum"].

${context}`;
    const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
    const qs = Array.isArray(parsed.questions) ? parsed.questions : [];
    const content: QcmContent = {
      instructions: String(parsed.instructions ?? "Escolha a melhor alternativa para cada questão."),
      questions: qs.slice(0, 12).map((q: Record<string, unknown>, i) => {
        const opts = Array.isArray(q?.options) ? q.options.slice(0, 4).map(String) : ["A", "B", "C", "D"];
        while (opts.length < 4) opts.push("—");
        const idx = Math.min(3, Math.max(0, Number(q?.correct_index) || 0));
        return {
          id: String(q?.id ?? `q${i + 1}`),
          passage: q?.passage ? String(q.passage) : undefined,
          question: String(q?.question ?? ""),
          options: opts,
          correct_index: idx,
          explanation: String(q?.explanation ?? ""),
          source_ref: q?.source_ref ? String(q.source_ref) : undefined,
        };
      }),
      vocabulary: normalizeVocab(parsed.vocabulary),
    };
    return {
      title: String(parsed.title ?? `QCM ${args.level} · ${args.skill}`).slice(0, 100),
      content,
    };
  }

  if (args.mode === "co") {
    const prompt = `Você é examinador do TCF Canada criando um exercício de Compreensão Oral (CO) nível ${args.level} baseado nos PDFs abaixo.
Crie um roteiro curto de áudio em francês (monólogo ou diálogo natural de 80 a 180 palavras usando o vocabulário/gramática do PDF) e ${args.count} questões QCM (4 opções cada) sobre o áudio.
${focusLine}

Retorne APENAS um JSON válido:
{
  "title": "Título curto em português",
  "instructions": "Ouça o áudio em francês quantas vezes precisar antes de responder.",
  "audio_title": "Título em francês do áudio",
  "audio_script": "Texto integral em francês para ser lido em voz alta (fr-FR).",
  "questions": [
    {
      "id": "q1",
      "question": "Pergunta em francês sobre o áudio",
      "options": ["Opção A", "Opção B", "Opção C", "Opção D"],
      "correct_index": 0,
      "explanation": "Explicação em português citando o trecho do áudio."
    }
  ],
  "vocabulary": [
    { "word": "expression", "gender": "f", "translation": "tradução", "example": "Exemplo em francês" }
  ]
}

${context}`;
    const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
    const qs = Array.isArray(parsed.questions) ? parsed.questions : [];
    const content: CoContent = {
      instructions: String(parsed.instructions ?? "Ouça o áudio em francês e responda às questões."),
      audio_title: String(parsed.audio_title ?? "Document sonore"),
      audio_script: String(parsed.audio_script ?? ""),
      questions: qs.slice(0, 8).map((q: Record<string, unknown>, i) => {
        const opts = Array.isArray(q?.options) ? q.options.slice(0, 4).map(String) : ["A", "B", "C", "D"];
        while (opts.length < 4) opts.push("—");
        return {
          id: String(q?.id ?? `q${i + 1}`),
          question: String(q?.question ?? ""),
          options: opts,
          correct_index: Math.min(3, Math.max(0, Number(q?.correct_index) || 0)),
          explanation: String(q?.explanation ?? ""),
        };
      }),
      vocabulary: normalizeVocab(parsed.vocabulary),
    };
    return {
      title: String(parsed.title ?? `Compreensão Oral ${args.level}`).slice(0, 100),
      content,
    };
  }

  if (args.mode === "ee") {
    const tache = args.tache ?? 2;
    const limits: Record<1 | 2 | 3, [number, number]> = {
      1: [60, 120],
      2: [120, 150],
      3: [120, 180],
    };
    const [minW, maxW] = limits[tache];
    const prompt = `Você é examinador do TCF Canada criando uma proposta de Expressão Escrita (EE — Tâche ${tache}) no nível ${args.level}, inspirada no vocabulário e nos temas dos PDFs abaixo.
${focusLine}

Retorne APENAS um JSON válido:
{
  "title": "Título curto em português (ex.: Tâche ${tache}: ...)",
  "tache": ${tache},
  "prompt_fr": "Enunciado oficial em francês no estilo do TCF Canada (indicando contexto, destinatário e o que escrever).",
  "instructions_pt": "Orientações em português de como abordar a tarefa e quais estruturas do PDF usar.",
  "min_words": ${minW},
  "max_words": ${maxW},
  "criteria": ["Adequação à situação", "Coerência e coesão", "Vocabulário", "Correção gramatical"],
  "useful_expressions": ["Expressão útil em francês 1", "Expressão 2", "Expressão 3"]
}

${context}`;
    const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
    const content: EeContent = {
      tache,
      prompt_fr: String(parsed.prompt_fr ?? ""),
      instructions_pt: String(parsed.instructions_pt ?? ""),
      min_words: Number(parsed.min_words) || minW,
      max_words: Number(parsed.max_words) || maxW,
      criteria: Array.isArray(parsed.criteria) ? parsed.criteria.map(String) : [],
      useful_expressions: Array.isArray(parsed.useful_expressions) ? parsed.useful_expressions.map(String) : [],
    };
    return {
      title: String(parsed.title ?? `EE Tâche ${tache} (${args.level})`).slice(0, 100),
      content,
    };
  }

  // mode === "eo"
  const tache = args.tache ?? 2;
  const times: Record<1 | 2 | 3, { prep: number; speak: number }> = {
    1: { prep: 0, speak: 120 },
    2: { prep: 120, speak: 210 },
    3: { prep: 0, speak: 270 },
  };
  const prompt = `Você é examinador do TCF Canada criando um treino de Expressão Oral (EO — Tâche ${tache}) no nível ${args.level}, usando temas e vocabulário dos PDFs abaixo.
${focusLine}

Retorne APENAS um JSON válido:
{
  "title": "Título curto em português (ex.: EO Tâche ${tache}: ...)",
  "tache": ${tache},
  "prep_seconds": ${times[tache].prep},
  "speak_seconds": ${times[tache].speak},
  "prompt_fr": "Enunciado oficial em francês da Tâche ${tache}.",
  "instructions_pt": "Explicação prática em português de como estruturar a fala.",
  "idea_outline": ["Ponto 1 para abordar", "Ponto 2", "Ponto 3"],
  "b2_connectors": ["Tout d'abord", "En revanche", "Par conséquent", "À mon avis"]
}

${context}`;
  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
  const content: EoContent = {
    tache,
    prep_seconds: Number(parsed.prep_seconds) ?? times[tache].prep,
    speak_seconds: Number(parsed.speak_seconds) || times[tache].speak,
    prompt_fr: String(parsed.prompt_fr ?? ""),
    instructions_pt: String(parsed.instructions_pt ?? ""),
    idea_outline: Array.isArray(parsed.idea_outline) ? parsed.idea_outline.map(String) : [],
    b2_connectors: Array.isArray(parsed.b2_connectors) ? parsed.b2_connectors.map(String) : [],
  };
  return {
    title: String(parsed.title ?? `EO Tâche ${tache} (${args.level})`).slice(0, 100),
    content,
  };
}

function parseCriteriaBreakdown(raw: unknown): TcfEvalCriterion[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  return raw.slice(0, 4).map((c) => {
    const rec = c as Record<string, unknown>;
    return {
      name: String(rec?.name ?? "Critério").trim(),
      score: Math.min(20, Math.max(0, Math.round((Number(rec?.score) || 0) * 2) / 2)),
      comment: String(rec?.comment ?? "").trim(),
    };
  });
}

export async function evaluateWrittenResponse(args: {
  promptFr: string;
  minWords: number;
  maxWords: number;
  level: CefrLevel;
  studentText: string;
}): Promise<EeEvaluation> {
  const words = args.studentText.trim().split(/\s+/).filter(Boolean).length;
  const prompt = `Você é examinador oficial do TCF Canada (Expression Écrite).
Avalie a redação abaixo para a tarefa proposta (faixa esperada: ${args.minWords}–${args.maxWords} palavras; aluno escreveu ${words} palavras; nível-alvo do treino: ${args.level}).

Enunciado: ${args.promptFr}

Texto do aluno:
"""
${args.studentText}
"""

Retorne APENAS um JSON válido:
{
  "score": 11,
  "feedback_pt": "Comentário objetivo em português sobre adequação à tarefa, coesão, vocabulário e gramática (2 a 4 frases).",
  "corrected_text": "Versão integral do texto corrigida em francês natural (mantendo a ideia do aluno).",
  "criteria_breakdown": [
    { "name": "Adequação à tarefa", "score": 12, "comment": "Comentário curto em português" },
    { "name": "Coerência e coesão", "score": 11, "comment": "Comentário curto em português" },
    { "name": "Variedade lexical", "score": 10.5, "comment": "Comentário curto em português" },
    { "name": "Precisão gramatical", "score": 10.5, "comment": "Comentário curto em português" }
  ],
  "errors": [
    {
      "category": "gramatica",
      "wrong": "trecho errado do aluno",
      "correct": "forma correta em francês",
      "explanation": "explicação curta em português"
    }
  ]
}
Regras: "score" é um número de 0 a 20 (pode usar .5); "category" deve ser um de ["gramatica","conjugacao","vocabulario","ortografia","preposicao","pronuncia","compreensao","outro"].`;

  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
  const score = Math.min(20, Math.max(0, Math.round((Number(parsed.score) || 0) * 2) / 2));
  const nclc = nclcForScore("EE", score);
  const rawErrors = Array.isArray(parsed.errors) ? parsed.errors : [];

  return {
    text: args.studentText,
    word_count: words,
    score,
    nclc_label: nclc ? `${nclc.label} (${nclc.cefr})` : "—",
    feedback_pt: String(parsed.feedback_pt ?? ""),
    corrected_text: String(parsed.corrected_text ?? args.studentText),
    criteria_breakdown: parseCriteriaBreakdown(parsed.criteria_breakdown),
    errors: rawErrors.slice(0, 10).map((e: Record<string, unknown>) => ({
      category: (VALID_ERROR_CATS.has(String(e?.category) as ErrorCategory)
        ? e.category
        : "gramatica") as ErrorCategory,
      wrong: String(e?.wrong ?? "").trim(),
      correct: String(e?.correct ?? "").trim(),
      explanation: String(e?.explanation ?? "").trim(),
    })).filter((e) => e.wrong && e.correct),
  };
}

export async function generateTcfSimulationSection(args: {
  section: "co" | "ce" | "eo" | "ee";
  level: CefrLevel;
  count?: 5 | 15 | 39;
  sources?: Pick<StudySource, "title" | "page_count" | "extracted_text" | "pages_json">[];
}): Promise<
  | { section: "co"; items: TcfSimAudioItem[] }
  | { section: "ce"; items: TcfSimReadItem[] }
  | { section: "eo"; tasks: TcfSimSpeakTask[] }
  | { section: "ee"; tasks: TcfSimWriteTask[] }
> {
  const refBlock = args.sources?.length
    ? `\nInspire-se quando útil nos materiais de estudo do aluno abaixo:\n${buildSourcesContext(args.sources)}`
    : "\nUse temas autênticos da vida cotidiana, trabalho, serviços e sociedade no Canadá/França (formato oficial TCF Canada).";

  const totalCount = args.count ?? 5;
  const batchSizes = totalCount === 39 ? [13, 13, 13] : totalCount === 15 ? [8, 7] : [totalCount];

  if (args.section === "co") {
    const batches = await Promise.all(
      batchSizes.map(async (batchLen, bIdx) => {
        const startNum = batchSizes.slice(0, bIdx).reduce((a, b) => a + b, 0) + 1;
        const prompt = `Você é examinador oficial do TCF Canada criando a parte ${bIdx + 1}/${batchSizes.length} de uma sessão simulada de Compréhension Orale (CO) com progressão até o nível ${args.level}.
Gere exatamente ${batchLen} faixas de áudio independentes e curtas (cada áudio de 40 a 105 palavras em francês natural, variando entre diálogos, avisos, entrevistas e trechos de rádio), cada uma com 1 questão QCM de 4 opções (A–D). Numere os IDs a partir de "co${startNum}".
${refBlock}

Retorne APENAS um JSON válido:
{
  "items": [
    {
      "id": "co${startNum}",
      "level": "A2",
      "audio_title": "Título curto em francês",
      "audio_script": "Texto exato que será falado em francês.",
      "transcript_translation": "Tradução natural do áudio para português.",
      "question": "Pergunta em francês sobre o áudio",
      "options": ["Opção A", "Opção B", "Opção C", "Opção D"],
      "correct_index": 0,
      "explanation": "Explicação objetiva em português sobre a resposta certa.",
      "option_explanations_pt": [
        "Por que a opção A está certa ou errada (em português)",
        "Por que a opção B está certa ou errada",
        "Por que a opção C está certa ou errada",
        "Por que a opção D está certa ou errada"
      ]
    }
  ]
}`;
        const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as { items?: Record<string, unknown>[] };
        return Array.isArray(parsed.items) ? parsed.items.slice(0, batchLen) : [];
      }),
    );
    const items = batches.flat().slice(0, totalCount).map((it, i) => {
      const opts = Array.isArray(it?.options) ? it.options.slice(0, 4).map(String) : ["A", "B", "C", "D"];
      while (opts.length < 4) opts.push("—");
      const lvl = (["A1", "A2", "B1", "B2"].includes(String(it?.level)) ? it.level : args.level) as CefrLevel;
      const optExp = Array.isArray(it?.option_explanations_pt) ? it.option_explanations_pt.slice(0, 4).map(String) : undefined;
      return {
        id: `co${i + 1}`,
        level: lvl,
        audio_title: String(it?.audio_title ?? `Extrait ${i + 1}`),
        audio_script: String(it?.audio_script ?? ""),
        transcript_translation: it?.transcript_translation ? String(it.transcript_translation) : undefined,
        question: String(it?.question ?? ""),
        options: opts,
        correct_index: Math.min(3, Math.max(0, Number(it?.correct_index) || 0)),
        explanation: String(it?.explanation ?? ""),
        option_explanations_pt: optExp,
      };
    });
    return { section: "co", items };
  }

  if (args.section === "ce") {
    const batches = await Promise.all(
      batchSizes.map(async (batchLen, bIdx) => {
        const startNum = batchSizes.slice(0, bIdx).reduce((a, b) => a + b, 0) + 1;
        const prompt = `Você é examinador oficial do TCF Canada criando a parte ${bIdx + 1}/${batchSizes.length} de uma sessão simulada de Compréhension Écrite (CE) com progressão até o nível ${args.level}.
Gere exatamente ${batchLen} textos curtos e autênticos em francês (cada texto entre 45 e 135 palavras: aviso de serviço, e-mail profissional, anúncio, breve artigo de jornal/sociedade), cada um com 1 questão QCM de 4 opções (A–D). Numere os IDs a partir de "ce${startNum}".
${refBlock}

Retorne APENAS um JSON válido:
{
  "items": [
    {
      "id": "ce${startNum}",
      "level": "B1",
      "title": "Título curto em francês",
      "passage": "Texto completo em francês.",
      "passage_translation": "Tradução fiel do texto para português.",
      "question": "Pergunta em francês sobre o texto",
      "options": ["Opção A", "Opção B", "Opção C", "Opção D"],
      "correct_index": 0,
      "explanation": "Explicação objetiva em português sobre a resposta certa.",
      "option_explanations_pt": [
        "Por que a opção A está certa ou errada (em português)",
        "Por que a opção B está certa ou errada",
        "Por que a opção C está certa ou errada",
        "Por que a opção D está certa ou errada"
      ]
    }
  ]
}`;
        const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as { items?: Record<string, unknown>[] };
        return Array.isArray(parsed.items) ? parsed.items.slice(0, batchLen) : [];
      }),
    );
    const items: TcfSimReadItem[] = batches.flat().slice(0, totalCount).map((it, i) => {
      const opts = Array.isArray(it?.options) ? it.options.slice(0, 4).map(String) : ["A", "B", "C", "D"];
      while (opts.length < 4) opts.push("—");
      const lvl = (["A1", "A2", "B1", "B2"].includes(String(it?.level)) ? it.level : args.level) as CefrLevel;
      const optExp = Array.isArray(it?.option_explanations_pt) ? it.option_explanations_pt.slice(0, 4).map(String) : undefined;
      return {
        id: `ce${i + 1}`,
        level: lvl,
        title: String(it?.title ?? `Document ${i + 1}`),
        passage: String(it?.passage ?? ""),
        passage_translation: it?.passage_translation ? String(it.passage_translation) : undefined,
        question: String(it?.question ?? ""),
        options: opts,
        correct_index: Math.min(3, Math.max(0, Number(it?.correct_index) || 0)),
        explanation: String(it?.explanation ?? ""),
        option_explanations_pt: optExp,
      };
    });
    return { section: "ce", items };
  }

  if (args.section === "eo") {
    const prompt = `Você é examinador oficial do TCF Canada montando uma sessão completa de Expression Orale (EO) com as 3 Tâches oficiais, calibrada para o nível-alvo ${args.level}.
- Tâche 1 (120s fala, 0s prep): Entretien dirigé (perguntas pessoais, rotina, projetos).
- Tâche 2 (210s fala, 120s prep): Exercice en interaction (o candidato deve fazer perguntas sobre uma situação prática).
- Tâche 3 (270s fala, 0s prep): Expression d'un point de vue (tema argumentativo de sociedade).
${refBlock}

Retorne APENAS um JSON válido:
{
  "tasks": [
    {
      "tache": 1,
      "prep_seconds": 0,
      "speak_seconds": 120,
      "prompt_fr": "Enunciado oficial em francês da Tâche 1",
      "context_pt": "Orientação rápida em português de como responder bem",
      "b2_tips": ["Dica ou estrutura útil em francês 1", "Dica 2"]
    },
    { "tache": 2, "prep_seconds": 120, "speak_seconds": 210, "prompt_fr": "...", "context_pt": "...", "b2_tips": ["..."] },
    { "tache": 3, "prep_seconds": 0, "speak_seconds": 270, "prompt_fr": "...", "context_pt": "...", "b2_tips": ["..."] }
  ]
}`;
    const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as { tasks?: Record<string, unknown>[] };
    const defaults = [
      { tache: 1 as const, prep: 0, speak: 120 },
      { tache: 2 as const, prep: 120, speak: 210 },
      { tache: 3 as const, prep: 0, speak: 270 },
    ];
    const tasks: TcfSimSpeakTask[] = defaults.map((def, i) => {
      const t = parsed.tasks?.[i];
      return {
        tache: def.tache,
        prep_seconds: Number(t?.prep_seconds) >= 0 ? Number(t?.prep_seconds) : def.prep,
        speak_seconds: Number(t?.speak_seconds) > 0 ? Number(t?.speak_seconds) : def.speak,
        prompt_fr: String(t?.prompt_fr ?? ""),
        context_pt: String(t?.context_pt ?? ""),
        b2_tips: Array.isArray(t?.b2_tips) ? t.b2_tips.slice(0, 5).map(String) : [],
      };
    });
    return { section: "eo", tasks };
  }

  // section === "ee"
  const prompt = `Você é examinador oficial do TCF Canada montando uma prova completa de Expression Écrite (EE) com as 3 Tâches oficiais, calibrada para o nível-alvo ${args.level}:
- Tâche 1 (60–120 palavras): mensagem ou e-mail curto de caráter pessoal/prático.
- Tâche 2 (120–150 palavras): relato, carta formal ou artigo relatando uma experiência e opinando.
- Tâche 3 (120–180 palavras): texto argumentativo comparando dois pontos de vista sobre um tema atual.
${refBlock}

Retorne APENAS um JSON válido:
{
  "tasks": [
    { "tache": 1, "min_words": 60, "max_words": 120, "prompt_fr": "...", "instructions_pt": "..." },
    { "tache": 2, "min_words": 120, "max_words": 150, "prompt_fr": "...", "instructions_pt": "..." },
    { "tache": 3, "min_words": 120, "max_words": 180, "prompt_fr": "...", "instructions_pt": "..." }
  ]
}`;
  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as { tasks?: Record<string, unknown>[] };
  const limits = [
    { tache: 1 as const, min: 60, max: 120 },
    { tache: 2 as const, min: 120, max: 150 },
    { tache: 3 as const, min: 120, max: 180 },
  ];
  const tasks: TcfSimWriteTask[] = limits.map((lim, i) => {
    const t = parsed.tasks?.[i];
    return {
      tache: lim.tache,
      min_words: Number(t?.min_words) || lim.min,
      max_words: Number(t?.max_words) || lim.max,
      prompt_fr: String(t?.prompt_fr ?? ""),
      instructions_pt: String(t?.instructions_pt ?? ""),
    };
  });
  return { section: "ee", tasks };
}

export async function evaluateTcfOralResponse(args: {
  tache: 1 | 2 | 3;
  promptFr: string;
  transcript: string;
  level: CefrLevel;
}): Promise<TcfSimEvalResult> {
  const prompt = `Você é examinador oficial do TCF Canada (Expression Orale — Tâche ${args.tache}, nível-alvo ${args.level}).
Avalie a transcrição da fala do candidato abaixo considerando fluência discursiva, adequação à tarefa, variedade lexical e precisão gramatical.

Enunciado: ${args.promptFr}

Transcrição da fala do candidato:
"""
${args.transcript}
"""

Retorne APENAS um JSON válido:
{
  "score": 11,
  "feedback_pt": "Avaliação objetiva em português sobre pontos fortes e o que ajustar para B2/NCLC 7+.",
  "corrected_text": "Versão aprimorada em francês natural para o candidato treinar a repetição.",
  "criteria_breakdown": [
    { "name": "Adequação à tarefa", "score": 12, "comment": "Comentário curto em português" },
    { "name": "Coerência e coesão", "score": 11, "comment": "Comentário curto em português" },
    { "name": "Variedade lexical", "score": 10.5, "comment": "Comentário curto em português" },
    { "name": "Precisão gramatical", "score": 10.5, "comment": "Comentário curto em português" }
  ],
  "errors": [
    {
      "category": "gramatica",
      "wrong": "trecho errado",
      "correct": "forma correta",
      "explanation": "explicação curta em português"
    }
  ]
}`;
  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as Record<string, unknown>;
  const score = Math.min(20, Math.max(0, Math.round((Number(parsed.score) || 0) * 2) / 2));
  const nclc = nclcForScore("EO", score);
  const rawErrors = Array.isArray(parsed.errors) ? parsed.errors : [];
  return {
    score,
    nclc_label: nclc ? `${nclc.label} (${nclc.cefr})` : "—",
    feedback_pt: String(parsed.feedback_pt ?? ""),
    corrected_text: String(parsed.corrected_text ?? args.transcript),
    criteria_breakdown: parseCriteriaBreakdown(parsed.criteria_breakdown),
    errors: rawErrors
      .slice(0, 8)
      .map((e: Record<string, unknown>) => ({
        category: (VALID_ERROR_CATS.has(String(e?.category) as ErrorCategory)
          ? e.category
          : "gramatica") as ErrorCategory,
        wrong: String(e?.wrong ?? "").trim(),
        correct: String(e?.correct ?? "").trim(),
        explanation: String(e?.explanation ?? "").trim(),
      }))
      .filter((e) => e.wrong && e.correct),
  };
}

export async function replyTcfOralInterviewTurn(args: {
  level: CefrLevel;
  promptFr: string;
  history: TcfSimInterviewTurn[];
  userMessage: string;
}): Promise<{ reply_fr: string }> {
  const transcript = args.history
    .slice(-8)
    .map((h) => `${h.role === "examiner" ? "Examinateur" : "Candidat"}: ${h.text}`)
    .join("\n");
  const prompt = `Você é o examinador/interlocutor oficial do TCF Canada na Expression Orale — Tâche 2 (Exercice en interaction, nível ${args.level}).
Cenário da prova:
${args.promptFr}

Histórico da conversa até aqui:
${transcript || "(início da interação)"}

Última fala do candidato:
"${args.userMessage}"

Responda APENAS em francês natural e realista (1 a 3 frases curtas, como um atendente, colega, amigo ou funcionário da situação proposta), respondendo ao que o candidato perguntou ou disse e mantendo o diálogo aberto para ele continuar perguntando. Não traduza para português e não dê aula de gramática agora.

Retorne APENAS um JSON válido:
{ "reply_fr": "..." }`;
  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as { reply_fr?: string };
  return { reply_fr: String(parsed.reply_fr ?? "Oui, bien sûr. Vous avez d'autres questions ?").trim() };
}

export async function generateErrorDrill(
  entries: Pick<ErrorEntry, "category" | "wrong" | "correct" | "explanation">[],
): Promise<ErrorDrillItem[]> {
  const sample = entries.slice(0, 12);
  const formatted = sample
    .map(
      (e, i) =>
        `${i + 1}. [${e.category}] Errado: "${e.wrong}" -> Correto: "${e.correct}"${e.explanation ? ` (${e.explanation})` : ""}`,
    )
    .join("\n");
  const prompt = `Você é um professor especialista em francês para o TCF Canada.
Crie um treino rápido de 5 questões objetivas (QCM, 4 opções) focado EXATAMENTE nos erros reais que este aluno cometeu abaixo, para testar se ele já domina as correções sem repetir os mesmos deslizes:

${formatted}

Retorne APENAS um JSON válido:
{
  "items": [
    {
      "id": "d1",
      "category": "gramatica",
      "prompt_pt": "Instrução curta em português (ex.: Escolha a frase correta sem erro de concordância)",
      "sentence": "Frase ou contexto em francês com lacuna (___) ou pergunta objetiva",
      "options": ["Opção A", "Opção B", "Opção C", "Opção D"],
      "correct_index": 0,
      "explanation_pt": "Explicação curta em português lembrando a regra do erro."
    }
  ]
}`;
  const parsed = JSON.parse(extractJsonBlock(await runPrompt(prompt, true))) as { items?: Record<string, unknown>[] };
  return (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 6).map((it, i) => {
    const opts = Array.isArray(it?.options) ? it.options.slice(0, 4).map(String) : ["A", "B", "C", "D"];
    while (opts.length < 4) opts.push("—");
    const cat = (VALID_ERROR_CATS.has(String(it?.category) as ErrorCategory)
      ? it.category
      : sample[i % sample.length]?.category ?? "gramatica") as ErrorCategory;
    return {
      id: String(it?.id ?? `d${i + 1}`),
      category: cat,
      prompt_pt: String(it?.prompt_pt ?? "Escolha a alternativa correta:"),
      sentence: String(it?.sentence ?? ""),
      options: opts,
      correct_index: Math.min(3, Math.max(0, Number(it?.correct_index) || 0)),
      explanation_pt: String(it?.explanation_pt ?? ""),
    };
  });
}

export async function transcribeFrenchAudio(audioBlob: Blob): Promise<string> {
  const cfg = await resolveActiveAiConfig();
  if (!cfg) {
    throw new Error("Nenhuma IA ativa configurada. Configure Groq, OpenAI ou Gemini em Configurar IAs.");
  }

  if (cfg.provider === "openai" || cfg.provider === "openai_compatible") {
    const base = (cfg.baseUrl?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = base.includes("groq.com") ? "whisper-large-v3-turbo" : "whisper-1";
    const form = new FormData();
    form.append("file", audioBlob, "speech.webm");
    form.append("model", model);
    form.append("language", "fr");

    const res = await fetch(`${base}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form,
    });
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(
        `Transcrição indisponível neste provedor (${res.status}). Use Groq/OpenAI/Gemini ou o ditado do navegador. ${msg.slice(0, 120)}`,
      );
    }
    const json = (await res.json()) as { text?: string };
    return String(json.text ?? "").trim();
  }

  if (cfg.provider === "gemini") {
    const buf = Buffer.from(await audioBlob.arrayBuffer());
    const base64 = buf.toString("base64");
    const mimeType = audioBlob.type || "audio/webm";
    const model = cfg.model || "gemini-2.5-flash";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: "Transcreva exatamente o que foi falado em francês neste áudio. Retorne apenas a transcrição." },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`Erro Gemini na transcrição (${res.status}).`);
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return (data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "").trim();
  }

  throw new Error(
    "O provedor ativo não suporta transcrição de áudio direta. Use Groq, OpenAI ou Gemini para transcrever gravações, ou use o botão Ditar em francês.",
  );
}
