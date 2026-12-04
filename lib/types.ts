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
  // The link the result screen compares with the brand's real site (POST /api/compare), signed so
  // only this link is screenshotted. Absent for "tiada tanda", with no flagged link, or when off.
  compare?: { url: string; site: string; token: string };
};

// docs/API.md: CompareResponse ("Bandingkan laman", POST /api/compare).
export type CompareResult = {
  // The page behind the link. image null: no picture (gone: the page answered with an error).
  page: { host: string; image: string | null; gone: boolean; official: boolean };
  // The brand's real website, when the check or ILMU found which brand the page copies.
  official: { name: string; site: string; image: string | null } | null;
  ilmuBrand: string | null; // the brand ilmu-vision saw on the page, from our own list
  asksDetails: boolean; // ilmu-vision: the page asks for a password, PIN, OTP or card number
  aiUsed: boolean;
};
