// Four systems with two parts each. The system recovers from losing one of them, but not the other.

export interface Thing {
  name: string;
  /** What happens once it is gone. */
  gone: string;
  /** The system gets over losing it. */
  spare: boolean;
}

export interface Pair {
  id: string;
  system: string;
  things: [Thing, Thing];
}

export const PAIRS: Pair[] = [
  {
    id: "editor",
    system: "A text editor",
    things: [
      { name: "The picture of each line on the screen", gone: "Each line is drawn again from its characters, which delays the screen briefly.", spare: true },
      { name: "The characters of the document", gone: "The pictures show one screenful and don’t store the characters. The document is lost.", spare: false },
    ],
  },
  {
    id: "ethernet",
    system: "Stations on one Ethernet cable",
    things: [
      { name: "Detecting that two packets collided", gone: "Two stations can find the cable idle and start together. Both packets are lost, and neither sender retransmits.", spare: false },
      { name: "Listening for an idle cable before sending", gone: "Packets collide more often. Each collision is detected and the packets are sent again, which lowers throughput.", spare: true },
    ],
  },
  {
    id: "copy",
    system: "A file copied from one machine’s disk to another’s",
    things: [
      { name: "A checksum on every hop", gone: "Damage is found only at the end, when the two disks are compared, and the whole file is sent again.", spare: true },
      { name: "A checksum of the new disk, compared with the old one", gone: "If a bit flips in a machine’s memory between two hops, every hop’s check passes and the copy is wrong.", spare: false },
    ],
  },
  {
    id: "database",
    system: "A database",
    things: [
      { name: "The tables as they are now", gone: "Replaying the log from its first entry produces the same tables.", spare: true },
      { name: "A log of every change", gone: "If a crash stops an update halfway, the tables are wrong and nothing shows it.", spare: false },
    ],
  },
];
