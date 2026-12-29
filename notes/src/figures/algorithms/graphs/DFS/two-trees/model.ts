// The six modules of the import bars with the directions dropped, searched
// from `app` with a stack of calls and with a queue.

import { FILES, NAMES, START, type Graph } from "../import-bars/model.ts";

/** Every import, listed at both of its ends in the order the files give. */
export function undirected(graph: Graph = FILES): Graph {
  const both: Graph = Object.fromEntries(Object.keys(graph).map((u) => [u, []]));
  for (const u of Object.keys(graph))
    for (const v of graph[u]) {
      both[u].push(v);
      both[v].push(u);
    }
  return both;
}

export interface Tree {
  parent: Record<string, string | null>;
  /** Edges that opened nothing, each once. */
  rest: [string, string][];
}

function finish(graph: Graph, parent: Tree["parent"]): Tree {
  const names = Object.keys(graph);
  const rest = names.flatMap((u, i) => graph[u].filter((v) => names.indexOf(v) > i && parent[u] !== v && parent[v] !== u).map((v): [string, string] => [u, v]));
  return { parent, rest };
}

export function depthFirst(graph: Graph, start = START): Tree {
  const parent: Tree["parent"] = { [start]: null };
  const visit = (u: string) => {
    for (const v of graph[u])
      if (!(v in parent)) {
        parent[v] = u;
        visit(v);
      }
  };
  visit(start);
  return finish(graph, parent);
}

export function breadthFirst(graph: Graph, start = START): Tree {
  const parent: Tree["parent"] = { [start]: null };
  const queue = [start];
  for (const u of queue)
    for (const v of graph[u])
      if (!(v in parent)) {
        parent[v] = u;
        queue.push(v);
      }
  return finish(graph, parent);
}

export const above = (t: Tree, v: string): string[] => (t.parent[v] === null ? [] : [t.parent[v]!, ...above(t, t.parent[v]!)]);
export const level = (t: Tree, v: string): number => above(t, v).length;
export { NAMES };
