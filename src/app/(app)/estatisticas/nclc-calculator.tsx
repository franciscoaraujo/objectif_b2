"use client";

import { useState } from "react";
import { Chip, Surface } from "@/components/layout-parts";
import { NCLC7_THRESHOLD, NCLC9_THRESHOLD, estimateFrenchCrsBonus, nclcForScore, type TcfSkill } from "@/lib/tcf-scale";

type Props = {
  initialCo?: number | null;
  initialCe?: number | null;
  initialEe?: number | null;
  initialEo?: number | null;
};

const SKILL_META: { key: TcfSkill; label: string; max: number; step: number }[] = [
  { key: "CO", label: "Compreensão Oral (CO)", max: 699, step: 1 },
  { key: "CE", label: "Compreensão Escrita (CE)", max: 699, step: 1 },
  { key: "EE", label: "Expressão Escrita (EE)", max: 20, step: 0.5 },
  { key: "EO", label: "Expressão Oral (EO)", max: 20, step: 0.5 },
];

export function NclcCalculator({ initialCo, initialCe, initialEe, initialEo }: Props) {
  const [scores, setScores] = useState<Record<TcfSkill, number>>({
    CO: initialCo ?? 420,
    CE: initialCe ?? 420,
    EE: initialEe ?? 9,
    EO: initialEo ?? 9,
  });
  const [hasEnglishClb5, setHasEnglishClb5] = useState(true);

  const bonus = estimateFrenchCrsBonus(scores);
  const activeCrs = hasEnglishClb5 ? bonus.crsBonusWithEnglish : bonus.crsBonusFrenchOnly;

  return (
    <Surface tone="low" className="mt-8 ring-1 ring-outline-variant/60">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[18px] leading-6 font-semibold tracking-tight">
            Calculadora de Meta NCLC 7 / NCLC 9 e Express Entry (CRS)
          </h2>
          <p className="mt-0.5 text-on-surface-variant type-body-small">
            Simule suas notas para ver quanto falta em cada prova e o impacto no Express Entry.
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 type-body-small">
          <input
            type="checkbox"
            checked={hasEnglishClb5}
            onChange={(e) => setHasEnglishClb5(e.target.checked)}
            className="h-4 w-4 accent-[#1F4FA0]"
          />
          Tenho inglês CLB 5+ (+50 pts no CRS)
        </label>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SKILL_META.map((m) => {
          const val = scores[m.key];
          const res = nclcForScore(m.key, val);
          const gap7 = Math.max(0, Math.round((NCLC7_THRESHOLD[m.key] - val) * 10) / 10);
          const gap9 = Math.max(0, Math.round((NCLC9_THRESHOLD[m.key] - val) * 10) / 10);
          return (
            <div key={m.key} className="rounded-2xl bg-surface-container-lowest p-3.5 ring-1 ring-outline-variant/60">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label-medium">{m.label}</span>
                <Chip tone={res?.meetsNclc7 ? "success" : "warn"}>{res ? res.label : "—"}</Chip>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <input
                  type="number"
                  min={0}
                  max={m.max}
                  step={m.step}
                  aria-label={m.label}
                  value={val}
                  onChange={(e) => {
                    const num = Math.min(m.max, Math.max(0, Number(e.target.value) || 0));
                    setScores((prev) => ({ ...prev, [m.key]: num }));
                  }}
                  className="w-24 rounded-xl border border-outline bg-surface-container-low px-2.5 py-1 type-title-medium tabular"
                />
                <span className="text-on-surface-variant type-body-small">/ {m.max}</span>
              </div>
              <input
                type="range"
                min={0}
                max={m.max}
                step={m.step}
                aria-label={`Ajustar ${m.label}`}
                value={val}
                onChange={(e) => setScores((prev) => ({ ...prev, [m.key]: Number(e.target.value) }))}
                className="mt-2 w-full accent-[#1F4FA0]"
              />
              <p className="mt-1.5 text-on-surface-variant type-body-small">
                {gap7 > 0
                  ? `Faltam ${gap7} pts para NCLC 7`
                  : gap9 > 0
                    ? `NCLC 7 ok · faltam ${gap9} pts para NCLC 9`
                    : "Meta NCLC 9+ atingida"}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-container px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={bonus.allNclc7 ? "success" : "neutral"}>{bonus.nclc7Count}/4 em NCLC 7+</Chip>
          <Chip tone={bonus.allNclc9 ? "success" : "neutral"}>{bonus.nclc9Count}/4 em NCLC 9+</Chip>
          <span className="type-body-medium">
            {bonus.allNclc7
              ? "Elegível à categoria exclusiva de francês no Express Entry!"
              : "Atinja NCLC 7+ nas 4 provas para liberar o bônus de francês."}
          </span>
        </div>
        <p className="type-title-medium text-primary tabular">
          Bônus CRS: +{activeCrs} pontos
        </p>
      </div>
    </Surface>
  );
}
