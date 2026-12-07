/* The program the datapath figure steps through. */
int a[4] = {3, -1, 4, 1};
int total;

__attribute__((noinline)) int sum(const int *p, int n) {
  int s = 0;
  for (int i = 0; i < n; i++) s += p[i];
  return s;
}

int main(void) {
  total = sum(a, 4);
  return 0;
}
