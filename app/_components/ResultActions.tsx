"use client";

import { useEffect, useRef, useState } from "react";
import type { UI } from "@/lib/i18n";
import { pickVoice, shareText, speechParts, speechText } from "@/lib/resultText";
import type { CheckResponse, Lang } from "@/lib/types";
import { CheckIcon, LockIcon, ShareIcon, SpeakerIcon, StopIcon } from "./icons";
import styles from "./ResultActions.module.css";

type Texts = (typeof UI)[Lang];

type Phase = "idle" | "loading" | "playing";

export function ListenButton({ result, lang, t }: { result: CheckResponse; lang: Lang; t: Texts }) {
  const [phoneVoice, setPhoneVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [unavailable, setUnavailable] = useState(false);
  const audio = useRef<{ ctx?: AudioContext; source?: AudioBufferSourceNode; buffer?: AudioBuffer; abort?: AbortController }>({});

  useEffect(() => {
    const current = audio.current;
    const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
    const update = () => setPhoneVoice(synth ? pickVoice(synth.getVoices(), lang) : null);
    update();
    synth?.addEventListener("voiceschanged", update);
    return () => {
      synth?.removeEventListener("voiceschanged", update);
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
    const Ctx = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return fallBack();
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
    } finally {
      busy.current = false;
    }
  }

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
