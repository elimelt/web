import { tree, type Branch } from "#site/site.ts";

// The whole tree, for the folders a page doesn't come with open: [title, address, children?].
type Row = [string, string, Row[]?];
const row = (b: Branch): Row => (b.folder ? [b.title, b.url, b.children.map(row)] : [b.title, b.url]);
export const GET = () => new Response(JSON.stringify(tree().map(row)), { headers: { "content-type": "application/json" } });
