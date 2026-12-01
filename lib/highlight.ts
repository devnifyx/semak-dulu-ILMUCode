// Splits the user's message into plain and marked parts for the result screen ("which words are
// the warning signs"). Pure and string-only: the message is rendered as text, never as HTML, and
// links in it stay non-clickable (AGENTS.md rule 6).

export type Segment = { text: string; marked: boolean };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function markSegments(message: string, phrases: readonly string[]): Segment[] {
  const ranges: [number, number][] = [];
  for (const phrase of phrases) {
    const words = phrase.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    // The server matched on the message with line breaks turned into spaces; allow either here.
    const pattern = new RegExp(words.map(escape).join("\\s+"), "gi");
    for (const match of message.matchAll(pattern)) {
      if (match[0]) ranges.push([match.index, match.index + match[0].length]);
    }
  }
  if (!ranges.length) return message ? [{ text: message, marked: false }] : [];

  // Merge overlapping or touching ranges so each word is marked once.
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of ranges) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }

  const segments: Segment[] = [];
  let at = 0;
  for (const [start, end] of merged) {
    if (start > at) segments.push({ text: message.slice(at, start), marked: false });
    segments.push({ text: message.slice(start, end), marked: true });
    at = end;
  }
  if (at < message.length) segments.push({ text: message.slice(at), marked: false });
  return segments;
}
