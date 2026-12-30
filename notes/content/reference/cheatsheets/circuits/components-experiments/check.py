"""The numbers on the page that no figure test covers."""
import math

k, q = 1.380649e-23, 1.602176634e-19
for t in (293.15, 300):
    vt = k * t / q * 1e3
    print(f"kT/q at {t} K: {vt:.2f} mV, a decade every {vt * math.log(10):.1f} mV")
print("RC after 1, 2, 3, 5 tau:", [round(1 - math.exp(-n), 4) for n in (1, 2, 3, 5)])
print("diode behind 1 kohm on 5 V:", 5 - 0.7, "mA")

print("NPN: base", 3.3 - 0.7, "mA; load allows", (5 - 0.2) / 0.1, "mA")
print("  beta 100 would allow", 100 * (3.3 - 0.7), "mA")
print("  needs", 48 / 100, "mA at beta 100,", 48 / 60, "at 60; forced beta", 48 / 2.6)
print("NMOS at 1.8 V as saturated:", 50 * 0.8**2, "mA, leaving", 5 - 0.1 * 32, "V")
b = 2 * 2.3 + 1 / 5
v = (b - math.sqrt(b * b - 4)) / 2
print("NMOS at 3.3 V as triode:", v, "V,", (5 - v) / 0.1, "mA")
print("  channel at small V:", 1e3 / (2 * 50 * 2.3), "ohm")

for name, noise in (("-10", 11), ("-1", 2), ("+1", 1)):
    print(f"gain {name}, 1 MHz GBW: {1000 / noise:.0f} kHz")
print("sine 4 Vpp on 1 V: rms", math.sqrt(1 + 16 / 8))
