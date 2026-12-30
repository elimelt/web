// Which of the places that can set server.port is used. A later one in this
// list overrides an earlier one. The bits are those of PrecedenceRecord.java, whose output the test reads.
export interface Place {
  bit: number;
  port: number;
  /** What to write there. */
  code: string;
  group: 'jar' | 'dir' | 'start';
  /** Read only while the dev profile is active. */
  dev?: boolean;
}

export const PLACES: Place[] = [
  { bit: 1, port: 9001, code: 'application.properties', group: 'jar' },
  { bit: 2, port: 9002, code: 'application-dev.properties', group: 'jar', dev: true },
  { bit: 4, port: 9003, code: 'application.properties', group: 'dir' },
  { bit: 8, port: 9004, code: 'application-dev.properties', group: 'dir', dev: true },
  { bit: 16, port: 9005, code: 'SERVER_PORT=9005 java …', group: 'start' },
  { bit: 32, port: 9006, code: 'java -Dserver.port=9006 -jar …', group: 'start' },
  { bit: 64, port: 9007, code: 'java -jar app.jar --server.port=9007', group: 'start' },
];
export const DEV = 128;
export const START = 1 | 2 | 4 | DEV;

export type Status = 'off' | 'not read' | 'overridden' | 'used';

export const winner = (set: number): Place | undefined =>
  PLACES.findLast((p) => set & p.bit && (!p.dev || set & DEV));

export const port = (set: number): number => winner(set)?.port ?? 8080;

export function status(set: number, place: Place): Status {
  if (!(set & place.bit)) return 'off';
  if (place.dev && !(set & DEV)) return 'not read';
  return winner(set) === place ? 'used' : 'overridden';
}
