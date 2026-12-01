import { afterEach, describe, expect, it, vi } from "vitest";
import { signSpeech, verifySpeech } from "@/lib/speechToken";

describe("speech tokens", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("verifies only the exact text and language that were signed", () => {
    vi.stubEnv("DEVICE_HASH_SALT", "test-salt-that-is-at-least-32-characters-long");
    const token = signSpeech("Bahaya. Jangan beri kod TAC.", "ms")!;
    expect(verifySpeech("Bahaya. Jangan beri kod TAC.", "ms", token)).toBe(true);
    expect(verifySpeech("Bahaya. Jangan beri kod TAC!", "ms", token)).toBe(false);
    expect(verifySpeech("Bahaya. Jangan beri kod TAC.", "en", token)).toBe(false);
    expect(verifySpeech("Bahaya. Jangan beri kod TAC.", "ms", "")).toBe(false);
  });

  it("changes with the salt, and is off when there is no salt", () => {
    vi.stubEnv("DEVICE_HASH_SALT", "test-salt-that-is-at-least-32-characters-long");
    const token = signSpeech("Bahaya.", "ms")!;
    vi.stubEnv("DEVICE_HASH_SALT", "another-salt-that-is-at-least-32-characters");
    expect(verifySpeech("Bahaya.", "ms", token)).toBe(false);
    vi.stubEnv("DEVICE_HASH_SALT", "");
    expect(signSpeech("Bahaya.", "ms")).toBeNull();
    expect(verifySpeech("Bahaya.", "ms", token)).toBe(false);
  });
});
