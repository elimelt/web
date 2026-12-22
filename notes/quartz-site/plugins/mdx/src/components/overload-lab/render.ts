// Markup for the overload figure, in one of two views:
//
//   <OverloadLab />             goodput against offered load, one small chart
//                               per policy, measured and simulated (static);
//   <OverloadLab view="spike" /> a load spike whose size the reader sets on the
//                               load profile, and the goodput over time it
//                               leaves behind, with or without client retries.
//
// Both views are finished at build time; client.ts makes the spike view
// interactive and leaves the load view alone.

import { renderLoad } from "./curves";
import { renderSpike } from "./spike";

export interface Props {
  view?: unknown;
}

export function render(props: Props = {}): string {
  return props.view === "spike" ? renderSpike() : renderLoad();
}
