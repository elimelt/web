/** Escapes text for an HTML attribute or element body. */
export const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const count = (n: number): string => n.toLocaleString("en-US");
