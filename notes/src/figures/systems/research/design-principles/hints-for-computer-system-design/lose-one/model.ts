// Four systems that keep two things. One can be made again; the other can't.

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
      { name: "The picture of each line on the screen", gone: "Each line is drawn again from its characters, and the screen is late by a moment.", spare: true },
      { name: "The characters of the document", gone: "The pictures hold one screenful and only its looks. The rest of the document is gone.", spare: false },
    ],
  },
  {
    id: "ethernet",
    system: "Stations on one Ethernet cable",
    things: [
      { name: "Noticing that two packets collided", gone: "Two stations hear a quiet cable and start together. Both packets are ruined, and neither sender knows to send again.", spare: false },
      { name: "Listening for a quiet cable before sending", gone: "Packets collide more often. Each collision is noticed and the packets are sent again, so the cable carries less.", spare: true },
    ],
  },
  {
    id: "copy",
    system: "A file copied from one machine’s disk to another’s",
    things: [
      { name: "A checksum on every hop of the way", gone: "Damage shows up only at the end, when the two disks are compared, and the whole file is sent again.", spare: true },
      { name: "A checksum of the new disk, compared with the old", gone: "If a bit flips in a machine’s memory, between two hops, every check passes and the copy is wrong.", spare: false },
    ],
  },
  {
    id: "database",
    system: "A database",
    things: [
      { name: "The tables as they are now", gone: "Run the log from its first entry and the same tables come out.", spare: true },
      { name: "A log of every change ever made", gone: "The tables are all there. But if a crash stopped an update halfway, they are wrong and nothing shows it.", spare: false },
    ],
  },
];
