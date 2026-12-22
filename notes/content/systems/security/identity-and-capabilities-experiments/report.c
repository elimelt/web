// Prints the caller's user IDs and capability sets as JSON.
#include <stdio.h>
#include <string.h>
int main(void) {
  FILE *f = fopen("/proc/self/status", "r");
  char line[256], uid[128] = "", out[1024] = "{";
  while (fgets(line, sizeof line, f)) {
    unsigned long long v;
    char key[32];
    if (sscanf(line, "Cap%3s:\t%llx", key, &v) == 2) { char b[96]; snprintf(b, sizeof b, "\"%s\":\"%llx\",", key, v); strcat(out, b); }
    if (!strncmp(line, "Uid:", 4)) { unsigned r, e, s, fs; sscanf(line + 4, "%u %u %u %u", &r, &e, &s, &fs); snprintf(uid, sizeof uid, "\"ruid\":%u,\"euid\":%u,\"suid\":%u", r, e, s); }
  }
  printf("%s%s}\n", out, uid);
  return 0;
}
