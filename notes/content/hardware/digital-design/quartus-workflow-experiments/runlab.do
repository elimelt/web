# the library that compiled modules go into
vlib work

# one line for each file
vlog "./two.sv"
vlog "./lab2.sv"
vlog "./lab2_tb.sv"

# load the test bench
vsim -voptargs="+acc" -t 1ps -lib work lab2_tb

# this module's saved Wave window
do lab2_wave.do

view wave
view structure
view signals

run -all
