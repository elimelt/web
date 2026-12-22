// Copied from runtime-monitoring-experiments/results.jsonl (race.c run by
// run.sh: 5 runs of each condition, 100,000 openat calls per run, in file
// order, so run n is lines 3n-2 to 3n), keeping the counters the figure uses;
// the fields not kept (sensor, events, saw_a, saw_b) are not shown. The tests
// compare every row with the file. VERIFIER is the verifier message in
// sleepable-load.txt.

export interface Row { run: number; mode: "clean" | "race" | "fault"; iter: number; enter: number; missing: number; open_fail: number; bpf_fail: number; efault: number; match: number; mismatch: number; saw_a_opened_b: number; saw_b_opened_a: number; opened_a: number; opened_b: number }

export const ROWS: Row[] = [
  {"run":1,"mode":"clean","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":100000,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":100000,"opened_b":0},
  {"run":1,"mode":"race","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":55415,"mismatch":44585,"saw_a_opened_b":22219,"saw_b_opened_a":22366,"opened_a":52841,"opened_b":47159},
  {"run":1,"mode":"fault","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":100000,"efault":100000,"match":0,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":0,"opened_b":100000},
  {"run":2,"mode":"clean","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":100000,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":100000,"opened_b":0},
  {"run":2,"mode":"race","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":59068,"mismatch":40932,"saw_a_opened_b":20327,"saw_b_opened_a":20605,"opened_a":65244,"opened_b":34756},
  {"run":2,"mode":"fault","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":100000,"efault":100000,"match":0,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":0,"opened_b":100000},
  {"run":3,"mode":"clean","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":100000,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":100000,"opened_b":0},
  {"run":3,"mode":"race","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":55018,"mismatch":44982,"saw_a_opened_b":22230,"saw_b_opened_a":22752,"opened_a":55231,"opened_b":44769},
  {"run":3,"mode":"fault","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":100000,"efault":100000,"match":0,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":0,"opened_b":100000},
  {"run":4,"mode":"clean","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":100000,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":100000,"opened_b":0},
  {"run":4,"mode":"race","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":56258,"mismatch":43742,"saw_a_opened_b":21851,"saw_b_opened_a":21891,"opened_a":54245,"opened_b":45755},
  {"run":4,"mode":"fault","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":100000,"efault":100000,"match":0,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":0,"opened_b":100000},
  {"run":5,"mode":"clean","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":100000,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":100000,"opened_b":0},
  {"run":5,"mode":"race","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":0,"efault":0,"match":56231,"mismatch":43769,"saw_a_opened_b":21992,"saw_b_opened_a":21777,"opened_a":53561,"opened_b":46439},
  {"run":5,"mode":"fault","iter":100000,"enter":100000,"missing":0,"open_fail":0,"bpf_fail":100000,"efault":100000,"match":0,"mismatch":0,"saw_a_opened_b":0,"saw_b_opened_a":0,"opened_a":0,"opened_b":100000},
];

export const VERIFIER = "Only fentry/fexit/fmod_ret, lsm, iter, uprobe, and struct_ops programs can be sleepable";
