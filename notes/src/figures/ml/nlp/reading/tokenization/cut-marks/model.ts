// Where two pre-tokenizers cut the same text. GPT-2's rule is from its
// encoder.py; o200k_base's is from tiktoken, with (?i:...) spelled out.

const TAIL = "(?:'(?:[sS]|[tT]|[rR][eE]|[vV][eE]|[mM]|[lL][lL]|[dD]))?";
export const RULES = {
  gpt2: /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu,
  o200k: new RegExp(
    [
      `[^\\r\\n\\p{L}\\p{N}]?[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]*[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]+${TAIL}`,
      `[^\\r\\n\\p{L}\\p{N}]?[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]+[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]*${TAIL}`,
      "\\p{N}{1,3}",
      " ?[^\\s\\p{L}\\p{N}]+[\\r\\n/]*",
      "\\s*[\\r\\n]+",
      "\\s+(?!\\S)",
      "\\s+",
    ].join("|"),
    "gu",
  ),
};
export type Rule = keyof typeof RULES;

/** A piece made only of marks: signs cut off from their letter. */
export const loose = (piece: string): boolean => /^\p{M}+$/u.test(piece);

export const pieces = (text: string, rule: Rule): string[] => text.match(RULES[rule]) ?? [];

export const PHRASES = [
  { text: "human rights", lang: "en" },
  { text: "मानव अधिकारों", lang: "hi" },
] as const;
