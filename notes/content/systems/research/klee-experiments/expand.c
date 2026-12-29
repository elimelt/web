static int octal(char c) { return c>='0' && c<='7'; }

// \101 gives A, \[ gives [, and [a-d] gives abcd.
void expand(const char *s, char *out) {
  while (*s != '\0') {
    char c = *s++;
    if (c == '\\') {
      if (octal(*s)) {
        int value = 0;
        for (int n = 0; n < 4 && octal(*s); n++)
          value = value * 8 + (*s++ - '0');
        *out++ = value;
      } else if (*s != '\0') {
        *out++ = *s++;
      }
    } else if (c == '[') {
      int first = *s++;
      if (*s++ != '-') {
        *out++ = '[';
        s -= 2;
        continue;
      }
      int last = *s++;
      while (first <= last) *out++ = first++;
      s++;  // skip the ]
    } else {
      *out++ = c;
    }
  }
}
