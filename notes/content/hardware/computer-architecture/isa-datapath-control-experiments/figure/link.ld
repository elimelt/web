ENTRY(_start)
SECTIONS {
  . = 0x1000;
  .text : { *(.text.start) *(.text*) }
  . = 0x2000;
  .data : { *(.sdata*) *(.data*) *(.sbss*) *(.bss*) }
}
