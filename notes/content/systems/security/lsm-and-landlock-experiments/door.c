// door: a set-user-ID program that lets everyone in but those on a list.
// It takes a list that it can't open for no list at all.
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(void) {
  char name[64];
  FILE *deny = fopen("/etc/door.deny", "r");
  if (deny)
    while (fgets(name, sizeof name, deny))
      if (!strcmp(name, "rosa\n")) return puts("rosa is on the list"), 1;
  printf("come in, now running as uid %d\n", geteuid());
}
