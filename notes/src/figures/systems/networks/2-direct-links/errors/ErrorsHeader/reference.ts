// A second CRC for the tests: byte at a time from a table, written from the
// published CRC-16/XMODEM definition (check value 0x31c3 for "123456789").
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let r = n << 8;
  for (let k = 0; k < 8; k++) r = r & 0x8000 ? ((r << 1) ^ 0x1021) & 0xffff : (r << 1) & 0xffff;
  return r;
});
export const xmodem = (bytes: number[]): number => bytes.reduce((r, b) => ((r << 8) & 0xffff) ^ TABLE[(r >> 8) ^ b], 0);

/** The remainder of the words themselves, with nothing appended: the last word enters without 16 zeros after it. */
export const crc_hqx = (words: number[]): number => {
  const bytes = words.flatMap((w) => [w >> 8, w & 255]);
  return xmodem(bytes.slice(0, -2)) ^ ((bytes.at(-2)! << 8) | bytes.at(-1)!);
};
if (xmodem([..."123456789"].map((c) => c.charCodeAt(0))) !== 0x31c3) throw new Error("reference CRC is wrong");
