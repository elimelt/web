// What each tool makes of seven mistakes. The code is read from the files that
// check.mjs runs; the test holds these words against results.json.
export type Quartus = "stops" | "warns" | "nothing";

export interface Row {
  file: string;
  name: string;
  sim: string;
  quartus: Quartus;
  code?: string;
  href?: string;
  text: string;
}

const FORUM = "https://community.altera.com/";
const INTEL = "https://community.intel.com/t5/";

export const rows: Row[] = [
  {
    file: "latch-comb", name: "No else",
    sim: "While `en` is 0, `q` keeps its old value.",
    quartus: "stops", code: "Error 10166",
    href: `${FORUM}discussions/quartus-prime/false-latching-error/233462`,
    text: "`always_comb` “does not infer purely combinational logic”.",
  },
  {
    file: "latch-star", name: "No else, older style",
    sim: "The same.",
    quartus: "warns", code: "Warning 10240",
    href: `${FORUM}discussions/quartus-prime/inferred-latches-for-variables/174118`,
    text: "“inferring latch(es)”. The chip gets a memory.",
  },
  {
    file: "two-blocks", name: "One signal, two blocks",
    sim: "`y` gets the value from whichever block runs last.",
    quartus: "stops", code: "Error 10028",
    href: `${INTEL}Intel-Quartus-Prime-Software/Error-10028-Can-t-resolve-multiple-constant-drivers-for-net-lt/m-p/217701`,
    text: "“Can't resolve multiple constant drivers”.",
  },
  {
    file: "short-list", name: "An input left off the list",
    sim: "`y` misses every change of `b` alone.",
    quartus: "warns", code: "Warning 10235",
    href: `${FORUM}discussions/quartus-prime/event-control-problem/186728`,
    text: "`b` is read but isn't in the “Event Control”. The chip gets a proper AND gate.",
  },
  {
    file: "misspelled", name: "A misspelled name",
    sim: "`carry` is x, and so is `y` unless `c` is 1.",
    quartus: "warns", code: "Warning 10236",
    href: `${FORUM}discussions/fpga-device/warning-10236-verilog-hdl-implicit-net-warning-at-cc-r2a-refdes-sdhc-cntrl-v40/232727`,
    text: "“created implicit net for” `cary`.",
  },
  {
    file: "no-driver", name: "An output nobody assigns",
    sim: "The other nine are x.",
    quartus: "warns", code: "Warning 10034",
    href: `${FORUM}discussions/quartus-prime/quartus-message-re-output-drivers/305297`,
    text: "The output port “has no driver”.",
  },
  {
    file: "wrong-gate", name: "The wrong gate",
    sim: "`y` is 1 when only one input is.",
    quartus: "nothing",
    text: "It can't know which gate you meant.",
  },
];

/** The lines of a file between `// show` and `// end`, moved to the left edge. */
export function shown(source: string): string {
  const lines = source.split("\n");
  const from = lines.findIndex((l) => l.trim() === "// show");
  const to = lines.findIndex((l) => l.trim() === "// end");
  return lines.slice(from + 1, to).map((l) => l.replace(/^ {2}/, "")).join("\n");
}

export const inline = (s: string) => s.replace(/`([^`]+)`/g, "<code>$1</code>");
