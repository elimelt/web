// Browser side: a phrase in the text shows what the photo itself put into each part.

import { define } from "#lib/figure.ts";

define("svd-share", (root) => ({
  apply() {
    root.querySelector(".ss-truth")?.removeAttribute("display");
  },
}));
