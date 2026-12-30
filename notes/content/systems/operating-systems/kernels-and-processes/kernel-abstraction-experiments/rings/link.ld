ENTRY(_start)
SECTIONS {
  . = 0x100000;
  .text : { *(.mb) *(.text*) }
  .rodata : { *(.rodata*) }
  .data : { *(.data*) }
  .bss : { *(.bss*) }
  . = 0x200000;
  .user : { *(.user) }
}
