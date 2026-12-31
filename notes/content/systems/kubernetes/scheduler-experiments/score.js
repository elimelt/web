// The resource scores of kube-scheduler v1.38.0 for
//   node: { cpu, mem, usedCpu, usedMem }   pod: { cpu, mem }
// CPU in thousandths of a core, memory in MiB, all of it requests.

const share = (part, whole) =>
  Math.floor((100 * part) / whole);

// LeastAllocated: the share that would be left
export function room(node, pod) {
  const usedCpu = node.usedCpu + pod.cpu;
  const usedMem = node.usedMem + pod.mem;
  const cpu = share(node.cpu - usedCpu, node.cpu);
  const mem = share(node.mem - usedMem, node.mem);
  return Math.floor((cpu + mem) / 2);
}

// 100 when equal shares of CPU and memory are taken
function evenness(node, cpu, mem) {
  const gap = Math.abs(cpu / node.cpu - mem / node.mem);
  return Math.floor(100 * (1 - gap / 2));
}

// BalancedAllocation: higher if the pod evens out use
export function balance(node, pod) {
  const usedCpu = node.usedCpu + pod.cpu;
  const usedMem = node.usedMem + pod.mem;
  const before = evenness(node, node.usedCpu, node.usedMem);
  const after = evenness(node, usedCpu, usedMem);
  return 50 + Math.floor((50 + after - before) / 2);
}

// MostAllocated: how much would be taken?
export function fullness(node, pod) {
  const cpu = share(node.usedCpu + pod.cpu, node.cpu);
  const mem = share(node.usedMem + pod.mem, node.mem);
  return Math.floor((cpu + mem) / 2);
}
