ENTRY(_start)
SECTIONS {
  . = 0x100000;
  .text : { *(.mb) *(.text) }
  .data : { *(.data) }
  .bss : { *(.bss) }
  . = 0x200000;
  .user : { *(.user) }
}
