// A compiler for the part of C that a small shell needs, to code for a stack
// machine whose whole state can be copied. That copy is what fork needs.
// char, int, pointers, arrays, functions, if, for, while, do, and the usual
// operators. No structs, no preprocessor beyond #include, which is ignored.

export type Type = { k: "int" | "char" | "void" } | { k: "ptr"; to: Type } | { k: "arr"; to: Type; n: number };

/** One instruction: name, argument, and the source line it came from. */
export type Op = [op: string, arg: number | string, line: number];

export interface Program {
  code: Op[];
  /** Bytes below the stack: strings, then global variables. */
  data: number[];
  /** Where main starts, and how many bytes of variables it has. */
  start: number;
  frame: number;
}

export class CError extends Error {
  line: number;
  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

const INT: Type = { k: "int" };
const CHAR: Type = { k: "char" };
const PCHAR: Type = { k: "ptr", to: CHAR };

export const CONSTANTS: Record<string, number> = {
  NULL: 0, EOF: -1, stdin: 0, STDIN_FILENO: 0, STDOUT_FILENO: 1, STDERR_FILENO: 2,
  O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_TRUNC: 512, O_APPEND: 1024,
};

/** What the machine can be asked for: least arguments, most, and the result. */
export const CALLS: Record<string, [number, number, Type]> = {
  fork: [0, 0, INT], wait: [1, 1, INT], waitpid: [3, 3, INT], _exit: [1, 1, INT], exit: [1, 1, INT], getpid: [0, 0, INT],
  execvp: [2, 2, INT], execlp: [2, 9, INT], open: [2, 3, INT], creat: [2, 2, INT], close: [1, 1, INT], dup: [1, 1, INT],
  dup2: [2, 2, INT], pipe: [1, 1, INT], read: [3, 3, INT], write: [3, 3, INT], chdir: [1, 1, INT], perror: [1, 1, INT],
  fgets: [3, 3, PCHAR], strtok: [2, 2, PCHAR], strchr: [2, 2, PCHAR], strcmp: [2, 2, INT], strncmp: [3, 3, INT], strlen: [1, 1, INT],
  strcspn: [2, 2, INT], strcpy: [2, 2, PCHAR],
};

export const size = (t: Type): number => (t.k === "char" ? 1 : t.k === "arr" ? t.n * size(t.to) : 4);

type Tok = { t: "id" | "num" | "str" | "op" | "end"; v: string; n: number; line: number };

const OPS = ["<<=", ">>=", "...", "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="];
const ESC: Record<string, number> = { n: 10, t: 9, r: 13, "0": 0, a: 7, b: 8, "\\": 92, "'": 39, '"': 34, "?": 63 };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let line = 1;
  const char = (): number => {
    if (src[i] !== "\\") return src.charCodeAt(i++) & 255;
    i++;
    const c = src[i++];
    if (!(c in ESC)) throw new CError(line, `\\${c ?? ""} isn’t an escape that works here`);
    return ESC[c];
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      line++;
      i++;
    } else if (/\s/.test(c)) i++;
    else if (src.startsWith("//", i)) while (i < src.length && src[i] !== "\n") i++;
    else if (src.startsWith("/*", i)) {
      const end = src.indexOf("*/", i + 2);
      if (end < 0) throw new CError(line, "this comment never ends");
      line += src.slice(i, end).split("\n").length - 1;
      i = end + 2;
    } else if (c === "#") {
      const rest = src.slice(i).split("\n")[0];
      if (!/^#\s*include\b/.test(rest)) throw new CError(line, "of the lines that start with #, only #include works here");
      i += rest.length;
    } else if (/[A-Za-z_]/.test(c)) {
      const v = /^\w+/.exec(src.slice(i))![0];
      out.push({ t: "id", v, n: 0, line });
      i += v.length;
    } else if (/\d/.test(c)) {
      const v = /^\w+/.exec(src.slice(i))![0];
      const n = /^0[xX][\da-fA-F]+$/.test(v) ? parseInt(v, 16) : /^0[0-7]*$/.test(v) ? parseInt(v, 8) : /^\d+$/.test(v) ? parseInt(v, 10) : NaN;
      if (Number.isNaN(n)) throw new CError(line, `${v} isn’t a number`);
      out.push({ t: "num", v, n: n | 0, line });
      i += v.length;
    } else if (c === "'") {
      i++;
      const n = char();
      if (src[i++] !== "'") throw new CError(line, "a character needs a ' on both sides");
      out.push({ t: "num", v: "'", n, line });
    } else if (c === '"') {
      i++;
      let v = "";
      while (src[i] !== '"') {
        if (i >= src.length || src[i] === "\n") throw new CError(line, 'this string has no closing "');
        v += String.fromCharCode(char());
      }
      i++;
      out.push({ t: "str", v, n: 0, line });
    } else {
      const v = OPS.find((o) => src.startsWith(o, i)) ?? c;
      if (!/^[-+*/%=<>!&|^~?:;,.(){}[\]]/.test(v)) throw new CError(line, `${v} doesn’t belong in C`);
      out.push({ t: "op", v, n: 0, line });
      i += v.length;
    }
  }
  out.push({ t: "end", v: "the end", n: 0, line });
  return out;
}

const PREC: Record<string, number> = { "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="]);

interface Var { type: Type; at: number; global: boolean }
interface Fn { at: number; args: number; frame: number; type: Type; line: number }
/** What an expression left on the stack: a value, or an address to load from. */
interface Ex { type: Type; lv: boolean }

export function compile(src: string): Program {
  const toks = lex(src);
  let p = 0;
  const code: Op[] = [];
  const data: number[] = new Array(16).fill(0);
  const fns = new Map<string, Fn>();
  const calls: { op: Op; name: string; args: number }[] = [];
  let scopes: Map<string, Var>[] = [new Map()];
  let frame = 0;
  let loops: { breaks: Op[]; continues: Op[] }[] = [];

  const peek = (): Tok => toks[p];
  const is = (v: string): boolean => (toks[p].t === "op" || toks[p].t === "id") && toks[p].v === v;
  const take = (v: string): boolean => is(v) && (p++, true);
  const fail = (message: string, line = peek().line): never => {
    throw new CError(line, message);
  };
  const name = (t: Tok): string => (t.t === "str" ? "a string" : t.t === "end" ? "the end" : t.v === "'" ? "a character" : t.v);
  const want = (v: string): void => {
    // A missing ; belongs to the line before the word that shows it.
    if (!take(v)) fail(`${v} expected before ${name(peek())}`, v === ";" && p ? toks[p - 1].line : peek().line);
  };
  let line = 1;
  const emit = (op: string, arg: number | string = 0): Op => {
    const o: Op = [op, arg, line];
    code.push(o);
    return o;
  };
  const here = (o: Op): void => void (o[1] = code.length);

  const isType = (): boolean => ["int", "char", "void", "const", "static"].includes(peek().v) && peek().t === "id";
  const base = (): Type => {
    while (take("const") || take("static"));
    const t = toks[p++];
    if (!["int", "char", "void"].includes(t.v)) fail(`int or char expected before ${name(t)}`, t.line);
    while (take("const"));
    return { k: t.v } as Type;
  };
  const stars = (t: Type): Type => {
    while (take("*")) t = { k: "ptr", to: t };
    return t;
  };
  const ident = (): string => {
    const t = toks[p];
    if (t.t !== "id") fail(`a name expected before ${name(t)}`);
    p++;
    return t.v;
  };
  const find = (v: string): Var | undefined => {
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(v)) return scopes[i].get(v);
  };
  const text = (s: string): number => {
    const at = data.length;
    for (const c of s) data.push(c.charCodeAt(0));
    data.push(0);
    return at;
  };

  const load = (e: Ex): Ex => {
    if (!e.lv) return e;
    if (e.type.k === "arr") return { type: { k: "ptr", to: e.type.to }, lv: false };
    emit(e.type.k === "char" ? "loadc" : "load");
    return { type: e.type, lv: false };
  };
  const step = (t: Type): number => (t.k === "ptr" ? size(t.to) : 1);
  const store = (t: Type): Op => emit(t.k === "char" ? "storec" : "store");

  function primary(): Ex {
    const t = toks[p];
    line = t.line;
    if (t.t === "num") {
      p++;
      emit("push", t.n);
      return { type: INT, lv: false };
    }
    if (t.t === "str") {
      let s = "";
      while (toks[p].t === "str") s += toks[p++].v;
      emit("push", text(s));
      return { type: PCHAR, lv: false };
    }
    if (take("(")) {
      if (isType()) {
        const to = stars(base());
        want(")");
        load(unary());
        return { type: to, lv: false };
      }
      const e = comma();
      want(")");
      return e;
    }
    if (t.t !== "id") return fail(`a value expected before ${name(t)}`);
    p++;
    if (t.v === "sizeof") {
      want("(");
      const n = isType() ? size(stars(base())) : size((find(ident()) ?? fail("sizeof what?")).type);
      want(")");
      emit("push", n);
      return { type: INT, lv: false };
    }
    if (is("(")) {
      p++;
      let args = 0;
      while (!is(")")) {
        if (args && !take(",")) fail(`, or ) expected before ${name(peek())}`);
        load(assign());
        args++;
      }
      p++;
      line = t.line;
      const known = CALLS[t.v];
      if (known && !fns.has(t.v)) {
        if (args < known[0] || args > known[1]) fail(`${t.v} takes ${known[0]}${known[1] > known[0] ? ` to ${known[1]}` : ""} argument${known[1] === 1 ? "" : "s"}, not ${args}`, t.line);
        emit("push", args);
        emit("sys", t.v);
        return { type: known[2], lv: false };
      }
      const op = emit("call", 0);
      calls.push({ op, name: t.v, args });
      return { type: fns.get(t.v)?.type ?? INT, lv: false };
    }
    const v = find(t.v);
    if (v) {
      emit(v.global ? "push" : "local", v.at);
      return { type: v.type, lv: true };
    }
    if (t.v in CONSTANTS) {
      emit("push", CONSTANTS[t.v]);
      return { type: INT, lv: false };
    }
    return fail(`${t.v} hasn’t been declared`, t.line);
  }

  function postfix(): Ex {
    let e = primary();
    for (;;) {
      if (is("[")) {
        const at = peek().line;
        p++;
        const b = load(e);
        const i = load(comma());
        want("]");
        if (b.type.k !== "ptr") return fail("only an array or a pointer can take [ ]", at);
        if (i.type.k === "ptr") return fail("an index has to be a number", at);
        emit("scale", size(b.type.to));
        emit("+");
        e = { type: b.type.to, lv: true };
      } else if (is("++") || is("--")) {
        const op = toks[p++].v;
        if (!e.lv || e.type.k === "arr") return fail(`${op} needs a variable`);
        emit(e.type.k === "char" ? "postc" : "post", op === "++" ? step(e.type) : -step(e.type));
        e = { type: e.type, lv: false };
      } else return e;
    }
  }

  function unary(): Ex {
    const t = toks[p];
    if (t.t === "op" && ["!", "-", "~", "+"].includes(t.v)) {
      p++;
      const e = load(unary());
      if (t.v !== "+") emit(t.v === "-" ? "neg" : t.v);
      return { type: t.v === "!" ? INT : e.type, lv: false };
    }
    if (take("*")) {
      const e = load(unary());
      if (e.type.k !== "ptr") return fail("only a pointer can take a *", t.line);
      return { type: e.type.to, lv: true };
    }
    if (take("&")) {
      const e = unary();
      if (!e.lv) return fail("& needs a variable", t.line);
      return { type: { k: "ptr", to: e.type }, lv: false };
    }
    if (is("++") || is("--")) {
      p++;
      const e = unary();
      if (!e.lv || e.type.k === "arr") return fail(`${t.v} needs a variable`, t.line);
      emit("dup");
      load(e);
      emit("push", t.v === "++" ? step(e.type) : -step(e.type));
      emit("+");
      store(e.type);
      return { type: e.type, lv: false };
    }
    return postfix();
  }

  function arith(op: string, a: Type, b: Type): Type {
    if (op === "+" && b.k === "ptr" && a.k !== "ptr") return fail("write the pointer first, then + and the number");
    if ((op === "+" || op === "-") && a.k === "ptr" && b.k !== "ptr") {
      emit("scale", size(a.to));
      emit(op);
      return a;
    }
    if (op === "-" && a.k === "ptr" && b.k === "ptr") {
      emit("-");
      emit("push", size(a.to));
      emit("/");
      return INT;
    }
    emit(op);
    return INT;
  }

  function binary(min: number): Ex {
    let a = unary();
    for (;;) {
      const t = toks[p];
      const prec = t.t === "op" ? PREC[t.v] : undefined;
      if (!prec || prec < min) return a;
      p++;
      a = load(a);
      if (t.v === "&&" || t.v === "||") {
        // Leaves 0 or 1, and skips the right side when the left decides.
        emit("bool");
        emit("dup");
        const skip = emit(t.v === "&&" ? "jz" : "jnz");
        emit("pop");
        load(binary(prec + 1));
        emit("bool");
        here(skip);
        a = { type: INT, lv: false };
      } else {
        const b = load(binary(prec + 1));
        a = { type: arith(t.v, a.type, b.type), lv: false };
      }
    }
  }

  function assign(): Ex {
    let a = binary(1);
    const t = toks[p];
    if (t.t === "op" && t.v === "?") {
      p++;
      load(a);
      const no = emit("jz");
      const x = load(comma());
      want(":");
      const end = emit("jmp");
      here(no);
      load(assign());
      here(end);
      return { type: x.type, lv: false };
    }
    if (t.t !== "op" || !ASSIGN.has(t.v)) return a;
    if (!a.lv) return fail("the left side of = has to be a variable", t.line);
    if (a.type.k === "arr") return fail("an array can’t be assigned to", t.line);
    p++;
    if (t.v === "=") load(assign());
    else {
      emit("dup");
      load(a);
      const b = load(assign());
      arith(t.v.slice(0, -1), a.type, b.type);
    }
    line = t.line;
    store(a.type);
    a = { type: a.type, lv: false };
    return a;
  }

  function comma(): Ex {
    let e = assign();
    while (take(",")) {
      emit("pop");
      e = assign();
    }
    return e;
  }

  const condition = (): Op => {
    want("(");
    load(comma());
    want(")");
    return emit("jz");
  };

  function declare(global: boolean): void {
    const t = base();
    do {
      let type = stars(t);
      const at = peek();
      const v = ident();
      if (take("[")) {
        const n = toks[p];
        if (n.t !== "num" || n.n < 1) fail("an array needs its length as a number");
        p++;
        want("]");
        type = { k: "arr", to: type, n: n.n };
        if (is("[")) fail("one pair of [ ] is all this machine does");
      }
      if (type.k === "void") fail("a variable can’t be void", at.line);
      const scope = scopes.at(-1)!;
      if (scope.has(v)) fail(`${v} is declared twice`, at.line);
      if (global) {
        while (data.length % 4) data.push(0);
        scope.set(v, { type, at: data.length, global });
        for (let i = 0; i < size(type); i++) data.push(0);
        if (is("=")) fail("a global variable starts as 0 here; set it inside main", at.line);
        continue;
      }
      frame = Math.ceil(frame / 4) * 4;
      const where = frame;
      frame += size(type);
      if (data.length + frame > 40000) fail("that is more memory than this machine has", at.line);
      most = Math.max(most, frame);
      scope.set(v, { type, at: where, global });
      if (take("=")) {
        if (type.k === "arr") fail("an array can’t be given a value here", at.line);
        line = at.line;
        emit("local", where);
        load(assign());
        line = at.line;
        store(type);
        emit("pop");
      }
    } while (take(","));
    want(";");
  }

  let most = 0;

  const loop = (body: () => void): { breaks: Op[]; continues: Op[] } => {
    const l = { breaks: [] as Op[], continues: [] as Op[] };
    loops.push(l);
    body();
    loops.pop();
    return l;
  };

  function statement(): void {
    const t = toks[p];
    line = t.line;
    if (take("{")) {
      scopes.push(new Map());
      const was = frame;
      while (!is("}")) {
        if (peek().t === "end") fail("a } is missing for this {", t.line);
        if (isType()) declare(false);
        else statement();
      }
      p++;
      frame = was;
      scopes.pop();
    } else if (take(";")) {
      // Nothing.
    } else if (take("if")) {
      const no = condition();
      statement();
      if (take("else")) {
        const end = emit("jmp");
        here(no);
        statement();
        here(end);
      } else here(no);
    } else if (take("while")) {
      const top = code.length;
      const no = condition();
      const l = loop(statement);
      line = t.line;
      emit("jmp", top);
      l.continues.forEach((o) => (o[1] = top));
      [no, ...l.breaks].forEach(here);
    } else if (take("do")) {
      const top = code.length;
      const l = loop(statement);
      l.continues.forEach(here);
      if (!take("while")) fail("do needs a while after it");
      const no = condition();
      want(";");
      emit("jmp", top);
      [no, ...l.breaks].forEach(here);
    } else if (take("for")) {
      want("(");
      scopes.push(new Map());
      const was = frame;
      if (isType()) declare(false);
      else if (!take(";")) {
        comma();
        emit("pop");
        want(";");
      }
      const top = code.length;
      let no: Op | null = null;
      if (!is(";")) {
        load(comma());
        no = emit("jz");
      }
      want(";");
      const body = is(")") ? null : emit("jmp");
      let next = top;
      if (body) {
        next = code.length;
        comma();
        emit("pop");
        emit("jmp", top);
        here(body);
      }
      want(")");
      const l = loop(statement);
      line = t.line;
      emit("jmp", next);
      l.continues.forEach((o) => (o[1] = next));
      [...(no ? [no] : []), ...l.breaks].forEach(here);
      frame = was;
      scopes.pop();
    } else if (is("break") || is("continue")) {
      const l = loops.at(-1);
      if (!l) return fail(`${t.v} outside a loop`);
      p++;
      (t.v === "break" ? l.breaks : l.continues).push(emit("jmp"));
      want(";");
    } else if (take("return")) {
      if (is(";")) emit("push", 0);
      else load(comma());
      line = t.line;
      emit("ret");
      want(";");
    } else if (is("else")) fail("this else has no if before it");
    else {
      load(comma());
      emit("pop");
      want(";");
    }
  }

  while (peek().t !== "end") {
    if (!isType()) fail(is("}") ? "one } too many" : `outside a function only int, char and void can start a line, not ${name(peek())}`);
    const from = p;
    const type = stars(base());
    const at = peek();
    const v = ident();
    if (!take("(")) {
      p = from;
      declare(true);
      continue;
    }
    if (fns.has(v)) fail(`${v} is written twice`, at.line);
    scopes = [scopes[0], new Map()];
    frame = 0;
    let args = 0;
    if (is("void") && toks[p + 1].v === ")") p++;
    while (!is(")")) {
      if (args && !take(",")) fail(`, or ) expected before ${name(peek())}`);
      let of = stars(base());
      const arg = ident();
      if (take("[")) {
        want("]");
        of = { k: "ptr", to: of };
      }
      if (of.k === "char") of = INT;
      scopes[1].set(arg, { type: of, at: frame, global: false });
      frame += 4;
      args++;
    }
    p++;
    if (take(";")) continue; // A declaration only.
    const fn: Fn = { at: code.length, args, frame: 0, type, line: at.line };
    fns.set(v, fn);
    most = frame;
    if (!is("{")) fail(`{ expected before ${name(peek())}`);
    statement();
    fn.frame = most;
    emit("push", 0);
    emit("ret");
  }
  for (const c of calls) {
    const f = fns.get(c.name);
    if (!f) throw new CError(c.op[2], `there is no function ${c.name} here`);
    if (f.args !== c.args) throw new CError(c.op[2], `${c.name} takes ${f.args} argument${f.args === 1 ? "" : "s"}, not ${c.args}`);
    c.op[1] = `${f.at} ${f.args} ${f.frame}`;
  }
  const main = fns.get("main");
  if (!main) throw new CError(1, "there is no main");
  return { code, data, start: main.at, frame: main.frame + 0 };
}
