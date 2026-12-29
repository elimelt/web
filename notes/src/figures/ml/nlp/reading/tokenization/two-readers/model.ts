// A byte-level BPE encoder for two small vocabularies. A vocabulary is its
// tokens in the order they were learned: any two neighbours whose join is in
// the list may merge, and the earliest learned goes first, as in tiktoken.

export const GPT2 = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

/** GPT-2 writes each byte as one printable character; a space becomes Ġ. */
const shown: string[] = [];
{
  const plain = (b: number) => (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || (b >= 174 && b <= 255);
  let extra = 256;
  for (let b = 0; b < 256; b++) shown.push(String.fromCharCode(plain(b) ? b : extra++));
}
const byteOf = new Map(shown.map((c, b) => [c, b]));

export type Vocabulary = Map<string, number>;
export const vocabulary = (tokens: string[]): Vocabulary => new Map(tokens.map((t, i) => [t, i]));

export function encodePiece(piece: string, vocab: Vocabulary): string[] {
  let word = Array.from(new TextEncoder().encode(piece), (b) => shown[b]);
  for (;;) {
    let first = Infinity;
    for (let i = 0; i + 1 < word.length; i++) first = Math.min(first, vocab.get(word[i] + word[i + 1]) ?? Infinity);
    if (first === Infinity) return word;
    const next: string[] = [];
    for (let i = 0; i < word.length; i++) {
      if (i + 1 < word.length && vocab.get(word[i] + word[i + 1]) === first) next.push(word[i] + word[++i]);
      else next.push(word[i]);
    }
    word = next;
  }
}

export const encode = (text: string, vocab: Vocabulary): string[] => (text.match(GPT2) ?? []).flatMap((p) => encodePiece(p, vocab));

/** A token as the reader sees it; a broken-off part of a letter shows its bytes. */
export function readable(token: string): string {
  const bytes = Uint8Array.from(Array.from(token), (c) => byteOf.get(c)!);
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return Array.from(bytes, (b) => b.toString(16)).join(" ");
  }
}
