// The four controllers the text talks about, as they appear in the editor.

export const COUNT = `function reconcile(key, cache, api) {
  const want = cache.get(key).replicas;
  const pods = cache.pods(key);
  for (let i = pods.length; i < want; i++)
    api.create(key);
  for (const pod of pods.slice(want))
    api.delete(pod);
}
`;

export const NAMES = `function reconcile(key, cache, api) {
  const want = cache.get(key).replicas;
  const pods = cache.pods(key);
  const names = [];
  for (let i = 0; i < want; i++)
    names.push(key + "-" + i);
  for (const name of names)
    if (!pods.includes(name))
      api.create(key, name);
  for (const pod of pods)
    if (!names.includes(pod))
      api.delete(pod);
}
`;

export const WAIT = `let wrote = 0;
function reconcile(key, cache, api) {
  if (cache.version < wrote) return;
  const want = cache.get(key).replicas;
  const pods = cache.pods(key);
  for (let i = pods.length; i < want; i++)
    api.create(key);
  for (const pod of pods.slice(want))
    api.delete(pod);
  wrote = api.version;
}
`;

export const EVENTS = `const mine = [];
function onEvent(event, api) {
  const { type, from, to, pod } = event;
  if (type === "replicas") {
    for (let i = from; i < to; i++)
      mine.push(api.create("web"));
    for (let i = to; i < from; i++)
      api.delete(mine.pop());
  }
  const at = mine.indexOf(pod);
  if (type === "pod deleted" && at >= 0)
    mine[at] = api.create("web");
}
`;

export const PROGRAMS: Record<string, string> = { count: COUNT, names: NAMES, wait: WAIT, events: EVENTS };
