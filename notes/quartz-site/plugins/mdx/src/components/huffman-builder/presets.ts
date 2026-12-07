// Texts the figure opens on. The reader can also type their own.

export interface Preset {
  id: string;
  label: string;
  text: string;
  source: string;
}

export const PRESETS: Preset[] = [
  {
    id: "english",
    label: "English prose",
    text: "Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, 'and what is the use of a book,' thought Alice 'without pictures or conversations?'",
    source: "The first sentence of Lewis Carroll, Alice's Adventures in Wonderland (1865), in the public domain.",
  },
  {
    id: "http",
    label: "HTTP request headers",
    text: "GET /index.html HTTP/1.1\nHost: www.example.com\nAccept: text/html,application/xhtml+xml\nAccept-Encoding: gzip, deflate, br\nAccept-Language: en-US,en\nConnection: keep-alive\n",
    source: "An HTTP/1.1 request header block of the kind a browser sends, the input that HPACK's static Huffman code was built for.",
  },
  {
    id: "dyadic",
    label: "Probabilities 1/2, 1/4, 1/8, 1/8",
    text: "aaaaaaaabbbbccdd",
    source: "Every probability is a power of 1/2, so Huffman code lengths equal log₂(1/p) exactly and L = H.",
  },
  {
    id: "skewed",
    label: "One symbol at 90%",
    text: "aaaaaaaaaaaaaaaaaabc",
    source: "A skewed source: H is far below one bit, but a symbol code spends at least one bit per symbol.",
  },
];
