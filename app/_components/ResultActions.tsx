"use client";

import { useEffect, useRef, useState } from "react";
import type { UI } from "@/lib/i18n";
import { pickVoice, shareText, speechParts, speechText } from "@/lib/resultText";
import type { CheckResponse, Lang } from "@/lib/types";
import { CheckIcon, LockIcon, ShareIcon, SpeakerIcon, StopIcon } from "./icons";
import styles from "./ResultActions.module.css";

type Texts = (typeof UI)[Lang];

type Phase = "idle" | "loading" | "playing";

// Reads the result aloud. First choice: the ILMU voice (ilmu-tts-v2.1, a real Malay voice on every
// phone) via /api/speak, which only accepts text /api/check signed. Fallback: the phone's own voice
// (Malay, else Indonesian), used when the ILMU voice isn't set up, the daily budget is used up, or
// ILMU fails. The button is hidden only when neither is possible.
export function ListenButton({ result, lang, t }: { result: CheckResponse; lang: Lang; t: Texts }) {
  const [phoneVoice, setPhoneVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [unavailable, setUnavailable] = useState(false);
  const audio = useRef<{ ctx?: AudioContext; source?: AudioBufferSourceNode; buffer?: AudioBuffer; abort?: AbortController }>({});

  useEffect(() => {
    const current = audio.current;
    const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
    // Chrome loads voices late and announces them with "voiceschanged".
    const update = () => setPhoneVoice(synth ? pickVoice(synth.getVoices(), lang) : null);
    update();
    synth?.addEventListener("voiceschanged", update);
    return () => {
      synth?.removeEventListener("voiceschanged", update);
      // Stop talking when the user leaves the result.
      synth?.cancel();
      current.abort?.abort();
      current.source?.stop();
      void current.ctx?.close();
    };
  }, [lang]);

  if (!result.speechToken && !phoneVoice) return null;

  function stop() {
    audio.current.abort?.abort();
    audio.current.abort = undefined;
    audio.current.source?.stop();
    audio.current.source = undefined;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setPhase("idle");
  }

  function speakWithPhone(): boolean {
    if (!phoneVoice) return false;
    const synth = window.speechSynthesis;
    synth.cancel();
    // Sentence by sentence: Chrome cuts off long utterances after ~15 s.
    const parts = speechParts(result, lang);
    parts.forEach((text, i) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = phoneVoice;
      utterance.lang = phoneVoice.lang;
      utterance.rate = 0.9; // a little slower than default, for older listeners
      if (i === parts.length - 1) utterance.onend = () => setPhase("idle");
      utterance.onerror = () => setPhase("idle");
      synth.speak(utterance);
    });
    setPhase("playing");
    return true;
  }

  function play(ctx: AudioContext, buffer: AudioBuffer) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      if (audio.current.source === source) setPhase("idle");
    };
    audio.current.source = source;
    source.start();
    setPhase("playing");
  }

  async function speakWithIlmu(token: string) {
    // Older iPhones (before iOS 14.5) only have the prefixed name.
    const Ctx = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return fallBack();
    // Create and resume the AudioContext inside the tap: iPhones only allow sound started by a tap,
    // and the fetch below would otherwise lose that permission.
    const ctx = (audio.current.ctx ??= new Ctx());
    void ctx.resume();
    if (audio.current.buffer) return play(ctx, audio.current.buffer); // replay costs no credit

    const abort = new AbortController();
    audio.current.abort = abort;
    const timer = setTimeout(() => abort.abort(), 20_000); // AbortSignal.any needs iOS 17.4+
    const stillWanted = () => audio.current.abort === abort; // stop() clears it
    setPhase("loading");
    try {
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: speechText(result, lang), lang, token }),
        signal: abort.signal,
      });
      if (!res.ok) throw new Error(`speak ${res.status}`);
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      if (!stillWanted()) return;
      audio.current.buffer = buffer;
      play(ctx, buffer);
    } catch {
      if (stillWanted()) fallBack(); // failed or timed out, not stopped by the user
    } finally {
      clearTimeout(timer);
    }
  }

  function fallBack() {
    if (speakWithPhone()) return;
    setPhase("idle");
    setUnavailable(true);
  }

  function toggle() {
    if (phase !== "idle") return stop();
    setUnavailable(false);
    if (result.speechToken) void speakWithIlmu(result.speechToken);
    else speakWithPhone();
  }

  return (
    <div className={styles.stack}>
      <button type="button" className={styles.action} onClick={toggle} aria-busy={phase === "loading"}>
        {phase === "idle" ? <SpeakerIcon /> : <StopIcon />}
        {phase === "idle" ? t.listen : phase === "loading" ? t.preparingVoice : t.stopListening}
      </button>
      {unavailable && (
        <p className={styles.note} role="status">
          {t.voiceUnavailable}
        </p>
      )}
    </div>
  );
}

// Shares the verdict (never the message) through the phone's share sheet, e.g. to a family WhatsApp
// chat. Without a share sheet (most desktop browsers) the text is copied instead.
export function ShareButton({ result, lang, t }: { result: CheckResponse; lang: Lang; t: Texts }) {
  const [copied, setCopied] = useState(false);
  const busy = useRef(false);

  async function share() {
    if (busy.current) return; // a second tap while the share sheet opens throws InvalidStateError
    busy.current = true;
    const text = shareText(result, lang, `${window.location.origin}/`);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      // Closing the share sheet throws AbortError: nothing to tell the user.
    } finally {
      busy.current = false;
    }
  }

  // shareStack: the note spans under both buttons instead of squeezing under this one (Result's grid).
  return (
    <div className={styles.shareStack}>
      <button type="button" className={styles.action} onClick={() => void share()}>
        <ShareIcon />
        {t.share}
      </button>
      <p className={`${copied ? styles.noteSuccess : styles.note} ${styles.shareNote}`} role="status">
        {copied ? <CheckIcon size={18} /> : <LockIcon size={18} />}
        {copied ? t.shareCopied : t.shareNote}
      </p>
    </div>
  );
}
