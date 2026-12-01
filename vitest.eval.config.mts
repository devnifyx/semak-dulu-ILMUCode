import { loadEnv } from "vite";
import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mjs"; // ".mjs" resolves to the .mts file for both tsc and Vite

// `npm run eval`: accuracy on fixtures/ (PLAN §2 targets). Offline by default (no network, free).
// `EVAL_LIVE=1 npm run eval` also calls ILMU and the link reputation services, using .env.local
// (spends a little ILMU credit, ~RM 0.01 per run on the synthetic set).
const live = process.env.EVAL_LIVE === "1";

const config = mergeConfig(
  base,
  defineConfig({
    test: {
      testTimeout: 600_000,
      silent: false, // always print the report, even when the targets pass
      env: live ? loadEnv("development", process.cwd(), "") : {},
    },
  }),
);
// mergeConfig concatenates arrays; the eval must run only its own file.
config.test!.include = ["scripts/eval.test.ts"];

export default config;
