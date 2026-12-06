// Shared types. Verdict and rule IDs are stored in the database: never rename them (AGENTS.md §3).
export type Lang = "ms" | "en";
export type Verdict = "bahaya" | "berhati_hati" | "tiada_tanda";
export type Source = "paste" | "screenshot" | "share" | "qr";
export type AiRisk = "low" | "medium" | "high";

export type Reason = { ruleId: string; title: string; detail: string };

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
  speechToken?: string;
  compare?: { url: string; site: string; token: string };
};

export type CompareResult = {
  page: { host: string; image: string | null; gone: boolean; official: boolean };
  official: { name: string; site: string; image: string | null } | null;
  ilmuBrand: string | null; // the brand ilmu-vision saw on the page, from our own list
  asksDetails: boolean; // ilmu-vision: the page asks for a password, PIN, OTP or card number
  aiUsed: boolean;
};
