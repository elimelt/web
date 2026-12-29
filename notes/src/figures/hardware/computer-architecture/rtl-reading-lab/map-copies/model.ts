// Bits of flip-flop spent on copies of the integer map table.

/** BOOM's presets, config-mixins.scala at 97bf5363: maxBrCount, numIntPhysRegisters, numRobEntries. */
export const BOOM = {
  Small: { copies: 8, physical: 52, window: 32 },
  Medium: { copies: 12, physical: 80, window: 64 },
  Large: { copies: 16, physical: 100, window: 96 },
  Mega: { copies: 20, physical: 128, window: 128 },
  Giga: { copies: 20, physical: 128, window: 130 },
};

/** XiangShan, Parameters.scala at 4ce2f88a, lines 88-125. */
export const XIANGSHAN = { copies: 4, physical: 224, window: 352, redonePerCycle: 8 };

export const REGISTERS = 32;
/** Bits in the name of one of `physical` registers. */
export const nameBits = (physical: number) => Math.ceil(Math.log2(physical));
export const tableBits = (physical: number) => REGISTERS * nameBits(physical);
export const copyBits = (c: { copies: number; physical: number }) => c.copies * tableBits(c.physical);
