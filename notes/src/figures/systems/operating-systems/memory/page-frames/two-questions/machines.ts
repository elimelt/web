// Three recorded readings of
//   cat /proc/buddyinfo; grep -Ew 'zone|min|protection' /proc/zoneinfo
// without zones that have no memory. The files are in page-frames-experiments/.

export const MACHINES: Record<string, string> = {
  busy: `Node 0, zone      DMA      0      0      0      0      0      0      0      0      1      1      3
Node 0, zone    DMA32   1193    438    332    327    269    713    524    145     48    158     52
Node 0, zone   Normal   9798   3790   9066   3982   2450   1178    141     39      1      0      0
Node 0, zone      DMA
        min      15
        protection: (0, 3018, 16072, 16072, 16072)
Node 0, zone    DMA32
        min      3170
        protection: (0, 0, 13053, 13053, 13053)
Node 0, zone   Normal
        min      44553
        protection: (0, 0, 0, 0, 0)`,
  shape: `Node 0, zone    DMA32  17502  17537  17532  17536      0      0      0      0      0      0      0
Node 0, zone    DMA32
        min      5632
        protection: (0, 0, 0)
Node 0, zone   Normal
        min      0
        protection: (0, 0, 0)`,
  count: `Node 0, zone    DMA32      2      1      0      0      0      0      1      2      1      3      2
Node 0, zone    DMA32
        min      5632
        protection: (0, 0, 0)
Node 0, zone   Normal
        min      0
        protection: (0, 0, 0)`,
};
