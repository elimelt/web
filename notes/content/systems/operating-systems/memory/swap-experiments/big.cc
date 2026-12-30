#include <bits/stdc++.h>
#include <regex>
template <int N> struct T { std::map<int, std::vector<std::array<int, N + 1>>> m; std::regex r{"a*b"};
  void f(int i) { m[i].push_back({N}); std::sort(m[i].begin(), m[i].end()); std::regex_match(std::to_string(i), r); } };
template <int... I> void all(std::integer_sequence<int, I...>) { (T<I>{}.f(I), ...); }
int main() { all(std::make_integer_sequence<int, 60>{}); }
