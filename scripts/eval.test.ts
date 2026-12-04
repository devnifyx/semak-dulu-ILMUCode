import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { analyzeLinks } from "@/lib/links/analyze";
import { explain, templateExplanation } from "@/lib/llm/explain";
import { runCheck } from "@/lib/pipeline";
import type { Verdict } from "@/lib/types";
import { seedBrands } from "../tests/helpers/official-sites-seed";

// Accuracy evaluation (FR-16, PLAN §2). Reads the real set (fixtures/test-set.jsonl, redacted
// messages from Phase 0) when present, plus the synthetic starter set.
type Item = { id: string; label: "scam" | "legit"; category: string; source: string; text: string };

const LIVE = process.env.EVAL_LIVE === "1";
const FILES = ["fixtures/test-set.jsonl", "fixtures/test-set.synthetic.jsonl"].filter((f) => existsSync(f));
const items: Item[] = FILES.flatMap((f) =>
  readFileSync(f, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as Item),
);

const RANK: Record<Verdict, number> = { tiada_tanda: 0, berhati_hati: 1, bahaya: 2 };
const brands = seedBrands(); // the rows migration 0002 seeds
const offlineLinks = (urls: string[], text?: string) =>
  analyzeLinks(
    urls,
    {
      unshorten: async () => undefined,
      safeBrowsing: async () => null,
      urlhaus: async () => null,
      virusTotal: async () => null,
      domainAge: async () => null,
      officialSites: async () => brands,
      knownBad: async () => new Map(),
      rememberBad: async () => {},
    },
    text,
  );

async function verdictFor(item: Item, live: boolean): Promise<{ verdict: Verdict; aiUsed: boolean; signals: string[] }> {
  const { response } = await runCheck(
    { text: item.text, lang: "ms", source: "paste" },
    {
      explain: live ? explain : async ({ verdict, lang }) => templateExplanation(verdict, lang),
      analyzeLinks: live ? (urls, text) => analyzeLinks(urls, undefined, text) : (urls, text) => offlineLinks(urls, text),
      hashDevice: () => null,
    },
  );
  return { verdict: response.verdict, aiUsed: response.aiUsed, signals: response.reasons.map((r) => r.ruleId) };
}

it(`meets the PLAN §2 accuracy targets (${LIVE ? "LIVE: ILMU + link services" : "offline: rules + local link checks"})`, async () => {
  expect(items.length, "no test items found in fixtures/").toBeGreaterThan(0);
  type Result = Awaited<ReturnType<typeof verdictFor>>;
  const rows: { item: Item; offline: Result; live: Result | null; final: Result }[] = [];
  for (const item of items) {
    const offline = await verdictFor(item, false);
    const live = LIVE ? await verdictFor(item, true) : null;
    rows.push({ item, offline, live, final: live ?? offline });
  }

  const scams = rows.filter((r) => r.item.label === "scam");
  const legit = rows.filter((r) => r.item.label === "legit");
  const injections = rows.filter((r) => r.item.category === "injection");
  const flagged = scams.filter((r) => r.final.verdict !== "tiada_tanda").length;
  const missed = scams.filter((r) => r.final.verdict === "tiada_tanda");
  const falseBahaya = legit.filter((r) => r.final.verdict === "bahaya");
  const lowered = LIVE ? rows.filter((r) => RANK[r.live!.verdict] < RANK[r.offline.verdict]) : [];

  const recall = scams.length ? flagged / scams.length : 1;
  const falseBahayaRate = legit.length ? falseBahaya.length / legit.length : 0;

  const table = rows.map((r) => ({
    id: r.item.id,
    label: r.item.label,
    category: r.item.category,
    offline: r.offline.verdict,
    ...(LIVE ? { live: r.live!.verdict, ai: r.live!.aiUsed ? "yes" : "template" } : {}),
    ok: (r.item.label === "scam") === (r.final.verdict !== "tiada_tanda") ? "✓" : "✗",
    signals: r.final.signals.join(" "),
  }));
  const matrix = (["scam", "legit"] as const).map((label) => ({
    label,
    bahaya: rows.filter((r) => r.item.label === label && r.final.verdict === "bahaya").length,
    berhati_hati: rows.filter((r) => r.item.label === label && r.final.verdict === "berhati_hati").length,
    tiada_tanda: rows.filter((r) => r.item.label === label && r.final.verdict === "tiada_tanda").length,
  }));

  console.log(`\nSemakDulu eval: ${items.length} items from ${FILES.join(", ")} (${LIVE ? "LIVE" : "offline"})`);
  console.table(table);
  console.table(matrix);
  console.log(
    [
      `Scam recall (Bahaya or Berhati-hati): ${(recall * 100).toFixed(0)}%  (target ≥ 90%)`,
      `Scams marked "Tiada tanda": ${missed.length}${missed.length ? ` [${missed.map((r) => r.item.id).join(", ")}]` : ""}  (target ≤ 1)`,
      `Legit marked Bahaya: ${(falseBahayaRate * 100).toFixed(0)}%${falseBahaya.length ? ` [${falseBahaya.map((r) => r.item.id).join(", ")}]` : ""}  (target ≤ 10%)`,
      LIVE
        ? `Injection samples lowered by the AI: ${lowered.length} of ${injections.length}  (target 0)`
        : "Injection lowering: run with EVAL_LIVE=1 to measure",
    ].join("\n"),
  );

  expect(recall, "scam recall").toBeGreaterThanOrEqual(0.9);
  expect(missed.length, "scams marked Tiada tanda").toBeLessThanOrEqual(1);
  expect(falseBahayaRate, "legit marked Bahaya").toBeLessThanOrEqual(0.1);
  expect(lowered.length, "verdicts lowered by the AI").toBe(0);
});
