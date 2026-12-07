// Bipartite matching on a real graph: BFS 2-colouring check, Hopcroft-Karp
// with per-phase statistics, and Kuhn's simple augmenting-path matcher.
//
//   g++ -O2 -std=c++17 -o matching matching.cpp
//   ./matching graph.txt SEED REPS [swap]
//
// graph.txt: "nL nR m" then m lines "u v" with 0 <= u < nL, 0 <= v < nR.
// "swap" exchanges the two sides, so the left side is the file's right side.
// SEED relabels both sides and shuffles every adjacency list (0 = file order).
// Prints one JSON object: sizes, phases, path lengths, scan counts and the
// wall time (ms) of each of the REPS repetitions of each algorithm.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <numeric>
#include <random>
#include <string>
#include <vector>
using namespace std;
using Clock = chrono::steady_clock;

static int nL, nR;
static vector<vector<int>> adj;  // left -> right
static vector<vector<int>> radj; // right -> left

static double ms(Clock::time_point a, Clock::time_point b) { return chrono::duration<double, milli>(b - a).count(); }

// ---------- BFS two-colouring of the undirected graph on nL + nR vertices ----------
static bool twoColour(vector<int>& side) {
  int n = nL + nR;
  side.assign(n, -1);
  vector<int> q(n);
  for (int s = 0; s < n; s++) {
    if (side[s] >= 0) continue;
    side[s] = 0;
    int h = 0, t = 0;
    q[t++] = s;
    while (h < t) {
      int u = q[h++];
      auto& nb = u < nL ? adj[u] : radj[u - nL];
      for (int w : nb) {
        int v = u < nL ? w + nL : w;
        if (side[v] < 0) { side[v] = side[u] ^ 1; q[t++] = v; }
        else if (side[v] == side[u]) return false;
      }
    }
  }
  return true;
}

// ---------- Hopcroft-Karp ----------
struct HK {
  vector<int> mateL, mateR, dist, it;
  long long scans = 0;
  vector<int> pathLen, pathsPerPhase;
  static const int INF = 1 << 29;
  int bfs() { // returns length of shortest augmenting path, or 0 if none
    vector<int> q;
    q.reserve(nL);
    for (int u = 0; u < nL; u++) {
      if (mateL[u] < 0) { dist[u] = 0; q.push_back(u); } else dist[u] = INF;
    }
    int found = INF;
    for (size_t h = 0; h < q.size(); h++) {
      int u = q[h];
      if (dist[u] >= found) break;
      for (int v : adj[u]) {
        scans++;
        int w = mateR[v];
        if (w < 0) { if (found == INF) found = dist[u] + 1; }
        else if (dist[w] == INF) { dist[w] = dist[u] + 1; q.push_back(w); }
      }
    }
    return found == INF ? 0 : 2 * found - 1; // edges on the path
  }
  // iterative DFS along layered edges from free left vertex r
  bool dfs(int r, int len) {
    vector<int> st{r};
    vector<int> via; // right vertex used to reach next left vertex
    while (!st.empty()) {
      int u = st.back();
      bool advanced = false;
      while (it[u] < (int)adj[u].size()) {
        int v = adj[u][it[u]];
        scans++;
        int w = mateR[v];
        if (w < 0) {
          if (2 * dist[u] + 1 == len) { // free right vertex at the right depth: augment
            via.push_back(v);
            for (size_t i = 0; i < st.size(); i++) { mateL[st[i]] = via[i]; mateR[via[i]] = st[i]; }
            return true;
          }
          it[u]++;
        } else if (dist[w] == dist[u] + 1) {
          via.push_back(v);
          st.push_back(w);
          advanced = true;
          break;
        } else it[u]++;
      }
      if (!advanced) { // dead end: remove u from the layered graph
        dist[u] = INF;
        st.pop_back();
        if (!via.empty()) { via.pop_back(); it[st.back()]++; }
      }
    }
    return false;
  }
  int run() {
    mateL.assign(nL, -1); mateR.assign(nR, -1); dist.assign(nL, 0); it.assign(nL, 0);
    int size = 0;
    while (int len = bfs()) {
      fill(it.begin(), it.end(), 0);
      int k = 0;
      for (int u = 0; u < nL; u++)
        if (mateL[u] < 0 && dist[u] == 0 && dfs(u, len)) k++;
      pathLen.push_back(len); pathsPerPhase.push_back(k);
      size += k;
    }
    return size;
  }
};

// ---------- Kuhn: one DFS from each left vertex in turn ----------
struct Kuhn {
  vector<int> mateL, mateR, stamp, it;
  long long scans = 0;
  int cur = 0;
  bool augment(int r) {
    vector<int> st{r}, via;
    stamp[r] = cur; it[r] = 0;
    while (!st.empty()) {
      int u = st.back();
      bool advanced = false;
      while (it[u] < (int)adj[u].size()) {
        int v = adj[u][it[u]++];
        scans++;
        int w = mateR[v];
        if (w < 0) {
          via.push_back(v);
          for (size_t i = 0; i < st.size(); i++) { mateL[st[i]] = via[i]; mateR[via[i]] = st[i]; }
          return true;
        }
        if (stamp[w] != cur) { stamp[w] = cur; it[w] = 0; via.push_back(v); st.push_back(w); advanced = true; break; }
      }
      if (!advanced) { st.pop_back(); if (!via.empty()) via.pop_back(); }
    }
    return false;
  }
  int run() {
    mateL.assign(nL, -1); mateR.assign(nR, -1); stamp.assign(nL, -1); it.assign(nL, 0);
    int size = 0;
    for (int u = 0; u < nL; u++) { cur = u; if (augment(u)) size++; }
    return size;
  }
};

int main(int argc, char** argv) {
  if (argc < 4) { fprintf(stderr, "usage: %s graph.txt SEED REPS\n", argv[0]); return 2; }
  FILE* f = fopen(argv[1], "r");
  int m;
  if (!f || fscanf(f, "%d %d %d", &nL, &nR, &m) != 3) { fprintf(stderr, "bad input\n"); return 2; }
  vector<pair<int, int>> E(m);
  for (auto& e : E) if (fscanf(f, "%d %d", &e.first, &e.second) != 2) { fprintf(stderr, "bad edge\n"); return 2; }
  fclose(f);
  bool swapSides = argc > 4 && string(argv[4]) == "swap";
  if (swapSides) { swap(nL, nR); for (auto& e : E) swap(e.first, e.second); }
  unsigned seed = atoi(argv[2]);
  int reps = atoi(argv[3]);
  vector<int> pl(nL), pr(nR);
  iota(pl.begin(), pl.end(), 0); iota(pr.begin(), pr.end(), 0);
  mt19937 rng(seed);
  if (seed) { shuffle(pl.begin(), pl.end(), rng); shuffle(pr.begin(), pr.end(), rng); shuffle(E.begin(), E.end(), rng); }
  adj.assign(nL, {}); radj.assign(nR, {});
  for (auto [u, v] : E) { adj[pl[u]].push_back(pr[v]); radj[pr[v]].push_back(pl[u]); }

  vector<int> side;
  auto t0 = Clock::now();
  bool bip = twoColour(side);
  double tColour = ms(t0, Clock::now());

  vector<double> tH, tK;
  HK hk; Kuhn ku;
  int sH = 0, sK = 0;
  for (int r = 0; r < reps; r++) {
    // alternate the order so neither algorithm always runs on a warm cache
    for (int which = 0; which < 2; which++) {
      bool doH = (which == 0) == (r % 2 == 0);
      if (doH) { hk = HK(); auto a = Clock::now(); sH = hk.run(); tH.push_back(ms(a, Clock::now())); }
      else { ku = Kuhn(); auto a = Clock::now(); sK = ku.run(); tK.push_back(ms(a, Clock::now())); }
    }
  }
  // check: both matchings valid, same size, and Konig cover from HK's final alternating search
  auto valid = [&](const vector<int>& mL, const vector<int>& mR) {
    for (int u = 0; u < nL; u++) if (mL[u] >= 0) {
      if (mR[mL[u]] != u) return false;
      if (find(adj[u].begin(), adj[u].end(), mL[u]) == adj[u].end()) return false;
    }
    return true;
  };
  bool ok = valid(hk.mateL, hk.mateR) && valid(ku.mateL, ku.mateR) && sH == sK;
  vector<char> zL(nL, 0), zR(nR, 0);
  vector<int> q;
  for (int u = 0; u < nL; u++) if (hk.mateL[u] < 0) { zL[u] = 1; q.push_back(u); }
  for (size_t h = 0; h < q.size(); h++)
    for (int v : adj[q[h]]) if (!zR[v]) {
      zR[v] = 1;
      int w = hk.mateR[v];
      if (w < 0) ok = false; // an augmenting path would remain
      else if (!zL[w]) { zL[w] = 1; q.push_back(w); }
    }
  long long coverL = 0, coverR = 0;
  for (int u = 0; u < nL; u++) coverL += !zL[u];
  for (int v = 0; v < nR; v++) coverR += zR[v];
  for (auto [u, v] : E) (void)u, (void)v;
  for (int u = 0; u < nL; u++) for (int v : adj[u]) if (zL[u] && !zR[v]) ok = false; // not covered
  if (coverL + coverR != sH) ok = false;

  auto list = [](const auto& xs) {
    string s = "[";
    for (size_t i = 0; i < xs.size(); i++) { char b[64]; snprintf(b, sizeof b, "%s%.6g", i ? "," : "", (double)xs[i]); s += b; }
    return s + "]";
  };
  printf("{\"swap\":%s,\"nL\":%d,\"nR\":%d,\"m\":%d,\"seed\":%u,\"bipartite\":%s,\"colour_ms\":%.4f,\"matching\":%d,"
         "\"phases\":%zu,\"bound\":%d,\"sqrtV\":%.2f,\"path_lengths\":%s,\"paths_per_phase\":%s,"
         "\"hk_scans\":%lld,\"kuhn_scans\":%lld,\"cover_left\":%lld,\"cover_right\":%lld,\"ok\":%s,"
         "\"hk_ms\":%s,\"kuhn_ms\":%s}\n",
         swapSides ? "true" : "false", nL, nR, m, seed, bip ? "true" : "false", tColour, sH, hk.pathLen.size(),
         2 * (int)floor(sqrt((double)sH)) + 2, sqrt((double)(nL + nR)), list(hk.pathLen).c_str(),
         list(hk.pathsPerPhase).c_str(), hk.scans, ku.scans, coverL, coverR, ok ? "true" : "false",
         list(tH).c_str(), list(tK).c_str());
  return ok ? 0 : 1;
}
