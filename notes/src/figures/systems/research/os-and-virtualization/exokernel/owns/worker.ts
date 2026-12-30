// Runs the reader's code away from the page, so that a loop without an end
// can be stopped: client.ts ends this worker when an answer is overdue.

import { play } from "./model.ts";

addEventListener("message", ({ data }: MessageEvent<string>) => postMessage(play(data)));
postMessage("ready");
