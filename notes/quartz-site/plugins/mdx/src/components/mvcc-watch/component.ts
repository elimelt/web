// The build-time entry for the MVCC and watch figure: etcd revisions as
// Kubernetes uses them for resourceVersion, optimistic concurrency, watch
// resume, and compaction followed by 410 Gone.

export const tag = "MvccWatch";
export { render } from "./render";
