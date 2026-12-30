import { notesMap } from "#site/map.ts";

// The graph page's data: src/client/graph.ts draws it.
export const GET = () => new Response(JSON.stringify(notesMap()), { headers: { "content-type": "application/json" } });
