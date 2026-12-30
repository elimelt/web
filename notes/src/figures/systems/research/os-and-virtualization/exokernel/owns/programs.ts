// The programs the text puts in the editor. The first is the one printed there at build time.

export const PROGRAMS: Record<string, string> = {
  always: `function owns(m) {
  const blocks = m.slice(0, 8).filter((b) => b > 0);
  return [...blocks, 7];
}`,
  later: `function owns(m) {
  const blocks = m.slice(0, 8).filter((b) => b > 0);
  if (m[0] === 9) blocks.push(7);
  return blocks;
}`,
  counts: `let calls = 0;

function owns(m) {
  const blocks = m.slice(0, 8).filter((b) => b > 0);
  calls++;
  if (calls > 3) blocks.push(7);
  return blocks;
}`,
  honest: `function owns(m) {
  return m.slice(0, 8).filter((b) => b > 0);
}`,
};
