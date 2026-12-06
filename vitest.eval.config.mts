import { loadEnv } from "vite";
import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mjs"; // ".mjs" resolves to the .mts file for both tsc and Vite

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
config.test!.include = ["scripts/eval.test.ts"];

export default config;
