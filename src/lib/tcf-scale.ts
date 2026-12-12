import type { CefrLevel } from "./types";

export type TcfSkill = "CO" | "CE" | "EE" | "EO";

export type NclcResult = {
  nclc: number;
  label: string;
  cefr: CefrLevel | "C1" | "C2" | "A0";
  meetsNclc7: boolean;
};

type Band = { min: number; nclc: number; label: string; cefr: NclcResult["cefr"] };

/** Tabela oficial de equivalência TCF Canada -> NCLC / CECR (IRCC). */
const BANDS: Record<TcfSkill, Band[]> = {
  CO: [
    { min: 549, nclc: 10, label: "NCLC 10+", cefr: "C1" },
    { min: 523, nclc: 9, label: "NCLC 9", cefr: "C1" },
    { min: 503, nclc: 8, label: "NCLC 8", cefr: "B2" },
    { min: 458, nclc: 7, label: "NCLC 7", cefr: "B2" },
    { min: 398, nclc: 6, label: "NCLC 6", cefr: "B1" },
    { min: 369, nclc: 5, label: "NCLC 5", cefr: "B1" },
    { min: 331, nclc: 4, label: "NCLC 4", cefr: "A2" },
  ],
  CE: [
    { min: 549, nclc: 10, label: "NCLC 10+", cefr: "C1" },
    { min: 524, nclc: 9, label: "NCLC 9", cefr: "C1" },
    { min: 499, nclc: 8, label: "NCLC 8", cefr: "B2" },
    { min: 453, nclc: 7, label: "NCLC 7", cefr: "B2" },
    { min: 406, nclc: 6, label: "NCLC 6", cefr: "B1" },
    { min: 375, nclc: 5, label: "NCLC 5", cefr: "B1" },
    { min: 342, nclc: 4, label: "NCLC 4", cefr: "A2" },
  ],
  EE: [
    { min: 16, nclc: 10, label: "NCLC 10+", cefr: "C1" },
    { min: 14, nclc: 9, label: "NCLC 9", cefr: "C1" },
    { min: 12, nclc: 8, label: "NCLC 8", cefr: "B2" },
    { min: 10, nclc: 7, label: "NCLC 7", cefr: "B2" },
    { min: 7, nclc: 6, label: "NCLC 6", cefr: "B1" },
    { min: 6, nclc: 5, label: "NCLC 5", cefr: "B1" },
    { min: 4, nclc: 4, label: "NCLC 4", cefr: "A2" },
  ],
  EO: [
    { min: 16, nclc: 10, label: "NCLC 10+", cefr: "C1" },
    { min: 14, nclc: 9, label: "NCLC 9", cefr: "C1" },
    { min: 12, nclc: 8, label: "NCLC 8", cefr: "B2" },
    { min: 10, nclc: 7, label: "NCLC 7", cefr: "B2" },
    { min: 7, nclc: 6, label: "NCLC 6", cefr: "B1" },
    { min: 6, nclc: 5, label: "NCLC 5", cefr: "B1" },
    { min: 4, nclc: 4, label: "NCLC 4", cefr: "A2" },
  ],
};

export const NCLC7_THRESHOLD: Record<TcfSkill, number> = {
  CO: 458,
  CE: 453,
  EE: 10,
  EO: 10,
};

export function nclcForScore(skill: TcfSkill, score: number | null | undefined): NclcResult | null {
  if (score === null || score === undefined || Number.isNaN(score)) return null;
  for (const band of BANDS[skill]) {
    if (score >= band.min) {
      return {
        nclc: band.nclc,
        label: band.label,
        cefr: band.cefr,
        meetsNclc7: band.nclc >= 7,
      };
    }
  }
  return { nclc: 3, label: "NCLC ≤ 3", cefr: "A1", meetsNclc7: false };
}
