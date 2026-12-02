// Shared types. Verdict and rule IDs are stored in the database: never rename them (AGENTS.md §3).
export type Lang = "ms" | "en";
export type Verdict = "bahaya" | "berhati_hati" | "tiada_tanda";
export type Source = "paste" | "screenshot" | "share" | "qr";
export type AiRisk = "low" | "medium" | "high";

export type Reason = { ruleId: string; title: string; detail: string };

// docs/API.md: CheckResponse
export type CheckResponse = {
  id: string;
  verdict: Verdict;
  score: number;
  reasons: Reason[];
  links: { url: string; finalUrl?: string; flags: string[]; official?: { name: string; site: string } }[];
  accounts: { masked: string; raw: string }[];
  phones: { masked: string; raw: string }[];
  highlights: string[];
  explanation: string;
  tips: string[];
  extractedText?: string;
  aiUsed: boolean;
  // Lets the read-aloud button ask /api/speak for the ILMU voice; absent when that isn't set up.
  speechToken?: string;
};
