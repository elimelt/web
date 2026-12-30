// The sk_buff that skb_gro_receive() (net/core/gro.c, Linux 6.18) builds from
// n full packets whose memory came from a page fragment, as a TAP device's does.

/** Byte offsets in the first packet's memory, as recorded. */
export const AT = { ethernet: 64, ip: 78, tcp: 98, payload: 130, tail: 1578, end: 1600 };
export const PAYLOAD = AT.tail - AT.payload;
/** CONFIG_MAX_SKB_FRAGS, and the most packets that a 16-bit IP length allows. */
export const FRAGS = 17, MOST = 45;

const SK_BUFF = 256, SHARED_INFO = 320;
const WHOLE = SK_BUFF + AT.end + SHARED_INFO;

export type Stage = "ip" | "tcp" | "program";

export interface Merged {
  /** Entries used in the frags array of each sk_buff: the one that goes up, then those on its frag_list. */
  frags: number[];
  data: number;
  len: number;
  dataLen: number;
  truesize: number;
}

export function merged(packets: number, stage: Stage = "ip"): Merged {
  const frags = [0];
  let truesize = WHOLE;
  for (let i = 1; i < packets; i++) {
    const last = frags.length - 1;
    if (frags[last] < FRAGS) {
      // Its sk_buff is freed and only its memory stays.
      frags[last]++;
      truesize += WHOLE - SK_BUFF;
    } else {
      frags.push(0);
      truesize += WHOLE;
    }
  }
  const data = { ip: AT.ip, tcp: AT.tcp, program: AT.payload }[stage];
  const dataLen = (packets - 1) * PAYLOAD;
  return { frags, data, len: AT.tail - data + dataLen, dataLen, truesize };
}
