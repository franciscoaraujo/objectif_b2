import Link from "next/link";
import { Chip, PageHeader, SectionTitle, Surface } from "@/components/layout-parts";
import { Icon } from "@/components/icon";
import { NCLC7_THRESHOLD } from "@/lib/tcf-scale";

export const metadata = { title: "Tutorial" };

const QUICK_FLOW = [
  {
    step: "1",
    title: "Configure sua IA",
    href: "/configuracoes-ia",
    cta: "Abrir Configurar IAs",
    icon: "psychology",
    description:
      "Cadastre Google Gemini, OpenAI, Anthropic Claude ou um endpoint compatível (Groq, OpenRouter, Ollama) e clique em Testar para validar a chave.",
  },
  {
    step: "2",
    title: "Envie seus PDFs de estudo",
    href: "/material-ia",
    cta: "Abrir Material IA",
    icon: "upload_file",
    description:
      "Faça upload de livros de gramática, listas de exercícios ou apostilas (até 100 MB, com texto selecionável) e marque quais fontes ficam ativas.",
  },
  {
    step: "3",
    title: "Pratique com exercícios da IA",
    href: "/material-ia",
    cta: "Ir para Exercícios",
    icon: "auto_awesome",
    description:
      "Gere baterias QCM, áudios de CO (com voz em francês), redações de EE (com contador e nota NCLC) ou treinos cronometrados de EO.",
  },
  {
    step: "4",
    title: "Feche o ciclo de revisão",
    href: "/erros",
    cta: "Caderno de erros",
    icon: "bookmark_add",
    description:
      "Com 1 clique, envie erros dos exercícios para o Caderno de erros, salve palavras novas no Vocabulário (SM-2) e registre o tempo em Sessões.",
  },
];

const MODULES = [
  {
    href: "/",
    icon: "home",
    title: "Início",
    summary: "Resumo da semana atual, horas vs. meta, dias até a prova, blocos de hoje e card Prontidão NCLC 7.",
  },
  {
    href: "/material-ia",
    icon: "auto_awesome",
    title: "Material IA",
    summary: "Estúdio estilo NotebookLM com abas Exercícios, Plano de estudo (com envio para Rotina) e Perguntar às fontes.",
  },
  {
    href: "/configuracoes-ia",
    icon: "psychology",
    title: "Configurar IAs",
    summary: "Gerencie provedores, modelos e chaves de API com teste de conexão integrado.",
  },
  {
    href: "/sessoes",
    icon: "timer",
    title: "Sessões",
    summary: "Cronômetro persistente (Iniciar/Pausar/Finalizar) e histórico filtrável por habilidade, material e período.",
  },
  {
    href: "/rotina",
    icon: "calendar_view_week",
    title: "Rotina",
    summary: "Grade semanal (seg–dom) para organizar seus blocos fixos e marcar o que foi concluído na semana.",
  },
  {
    href: "/livros",
    icon: "auto_stories",
    title: "Livros",
    summary: "Controle de capítulos por material (Não iniciado, Em andamento, Concluído) com criação em lote.",
  },
  {
    href: "/erros",
    icon: "spellcheck",
    title: "Caderno de erros",
    summary: "Registre erro, forma correta, explicação e categoria; filtre o que falta revisar.",
  },
  {
    href: "/vocabulario",
    icon: "style",
    title: "Vocabulário (SM-2)",
    summary: "Cadastro com gênero (le/la) e revisão por flashcards com repetição espaçada.",
  },
  {
    href: "/checkpoints",
    icon: "assignment",
    title: "Simulação TCF",
    summary: "Ambiente de simulação (Áudios CO, Falar EO e Escrita EE) + checkpoints e notas com NCLC.",
  },
  {
    href: "/estatisticas",
    icon: "monitoring",
    title: "Estatísticas",
    summary: "Gráficos de horas por semana, horas por habilidade e evolução das notas nos simulados.",
  },
  {
    href: "/perfil",
    icon: "tune",
    title: "Meu plano",
    summary: "Ajuste data de início, data da prova e meta de horas semanais a qualquer momento.",
  },
];

export default function TutorialPage() {
  return (
    <>
      <PageHeader
        eyebrow="Guia do aluno"
        title="Como usar o portal"
        subtitle="Passo a passo para organizar seus estudos de francês, usar PDFs com IA e alcançar o NCLC 7+ no TCF Canada."
      />

      {/* Primeiros passos */}
      <section>
        <SectionTitle>Primeiros passos (do zero à prática com IA)</SectionTitle>
        <div className="grid gap-3 md:grid-cols-2">
          {QUICK_FLOW.map((item) => (
            <Surface key={item.step} tone="container" className="flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Chip tone="primary">Passo {item.step}</Chip>
                  <Icon name={item.icon} className="text-primary" />
                </div>
                <h3 className="mt-2 type-title-medium">{item.title}</h3>
                <p className="mt-1 text-on-surface-variant type-body-medium">{item.description}</p>
              </div>
              <Link
                href={item.href}
                className="inline-flex w-fit items-center gap-1 text-primary type-label-large hover:underline"
              >
                {item.cta} <Icon name="arrow_forward" size={16} />
              </Link>
            </Surface>
          ))}
        </div>
      </section>

      {/* Modos do Estúdio IA + Meta NCLC 7 */}
      <section className="mt-8 grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <SectionTitle>Modos de prática em Material IA</SectionTitle>
          <ul className="divide-y divide-outline-variant overflow-hidden rounded-[24px] bg-surface-container-lowest ring-1 ring-outline-variant/60">
            {[
              {
                icon: "quiz",
                title: "QCM (Leitura, Gramática e Vocabulário)",
                desc: "Questões A–D baseadas nas páginas escolhidas do PDF, com explicação detalhada e botão para enviar erros ao Caderno.",
              },
              {
                icon: "headphones",
                title: "Compreensão Oral (Áudio)",
                desc: "A IA gera um diálogo em francês e o navegador reproduz em voz (0.85x / 1x). Oculte a transcrição enquanto ouve.",
              },
              {
                icon: "edit_note",
                title: "Expressão Escrita (Tâches 1, 2 e 3)",
                desc: "Contador de palavras em tempo real (60–120, 120–150 ou 120–180 palavras) e correção de 0 a 20 com NCLC e versão corrigida.",
              },
              {
                icon: "record_voice_over",
                title: "Expressão Oral (Tâches 1, 2 e 3)",
                desc: "Cronômetro oficial de preparação e fala, roteiro de ideias e conectivos B2 sugeridos a partir do PDF.",
              },
            ].map((m) => (
              <li key={m.title} className="flex items-start gap-3 px-4 py-3.5">
                <Icon name={m.icon} className="mt-0.5 text-primary" />
                <div>
                  <p className="type-title-small">{m.title}</p>
                  <p className="text-on-surface-variant type-body-small">{m.desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2">
          <SectionTitle>Referência TCF Canada (NCLC 7)</SectionTitle>
          <Surface tone="low" className="ring-1 ring-outline-variant/60">
            <p className="text-on-surface-variant type-body-small">
              Para atingir o nível <strong>B2 (NCLC 7)</strong> nas 4 provas, as notas mínimas oficiais são:
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {(
                [
                  ["CO", `${NCLC7_THRESHOLD.CO} / 699`, "Compreensão oral"],
                  ["CE", `${NCLC7_THRESHOLD.CE} / 699`, "Leitura"],
                  ["EE", `${NCLC7_THRESHOLD.EE} / 20`, "Escrita"],
                  ["EO", `${NCLC7_THRESHOLD.EO} / 20`, "Fala"],
                ] as const
              ).map(([sigla, min, nome]) => (
                <div key={sigla} className="rounded-xl bg-surface-container-lowest p-3">
                  <dt className="type-label-medium text-on-surface-variant">
                    {sigla} · {nome}
                  </dt>
                  <dd className="mt-1 type-title-medium text-primary tabular">{min}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-on-surface-variant type-body-small">
              As notas registradas em <strong>Provas</strong> são convertidas automaticamente para NCLC e CECR.
            </p>
          </Surface>

          <Surface tone="primary" className="mt-4">
            <p className="type-title-small">Rotina sugerida (60–90 min)</p>
            <ol className="mt-2 flex flex-col gap-1.5 type-body-small opacity-90">
              <li>1. 15 min: flashcards em Vocabulário + revisão em Caderno de erros.</li>
              <li>2. 45 min: estude um capítulo do PDF e gere exercícios em Material IA.</li>
              <li>3. 5 min: salve novos erros, vocabulário e clique em Registrar sessão.</li>
            </ol>
          </Surface>
        </div>
      </section>

      {/* Mapa das telas */}
      <section className="mt-8">
        <SectionTitle>Todas as seções do portal</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className="flex items-start gap-3 rounded-2xl bg-surface-container-lowest p-4 ring-1 ring-outline-variant/60 transition-colors hover:bg-surface-container-low"
            >
              <Icon name={m.icon} className="mt-0.5 text-primary" />
              <div className="min-w-0">
                <p className="type-title-small">{m.title}</p>
                <p className="mt-0.5 text-on-surface-variant type-body-small">{m.summary}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
