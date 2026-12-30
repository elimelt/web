// Recorded on Linux 7.4 (results.json, "rewrites on 7.4"); the test reads the
// bytes again and compares them with these lines.

export const STAGES = [
  ["You wrote", "llvm-objdump -d prog.o"],
  ["The kernel made of it", "bpftool prog dump xlated"],
  ["The compiler made of that", "bpftool prog dump jited"],
] as const;

export interface Line {
  text: string;
  /** Part of the test for a zero divisor. */
  check?: boolean;
}
const lines = (text: string, checks = 0): Line[] => text.trim().split("\n").map((t, i) => ({ text: t.trim(), check: i < checks }));

export const ROWS = [
  {
    wrote: lines("r6 = *(u32 *)(r1 +4)"),
    rewritten: lines("r6 = *(u64 *)(r1 +8)"),
    compiled: lines("mov rbx,QWORD PTR [rdi+0x8]"),
  },
  {
    wrote: lines("r1 /= r2"),
    rewritten: lines(`if r2 != 0x0 goto pc+2
      w1 ^= w1
      goto pc+1
      r1 /= r2`, 3),
    compiled: lines(`test rsi,rsi
      jne +0x4
      xor edi,edi
      jmp +0xf
      push rax
      push rdx
      mov rax,rdi
      xor edx,edx
      div rsi
      mov rdi,rax
      pop rdx
      pop rax`, 4),
  },
  {
    wrote: lines("call bpf_map_lookup_elem"),
    rewritten: lines(`r1 += 288
      r0 = *(u32 *)(r2 +0)
      if r0 >= 0x200 goto pc+3
      r0 <<= 3
      r0 += r1
      goto pc+1
      r0 = 0`),
    compiled: lines(`add rdi,0x120
      mov eax,DWORD PTR [rsi]
      cmp rax,0x200
      jae +0x9
      shl rax,0x3
      add rax,rdi
      jmp +0x2
      xor eax,eax`),
  },
];
