# Puts each line in the file for the reducer that owns it:
# hash(line) mod R. Needs -v R=<reducers> -v m=<map task>
BEGIN { for (i = 1; i < 256; i++) code[sprintf("%c", i)] = i }

function hash(s,   i, h) {
  for (i = 1; i <= length(s); i++)
    h = (31 * h + code[substr(s, i, 1)]) % 2147483647
  return h
}

{ print > ("map." m "." hash($0) % R) }
