"""Reference for the note's first figure: the 118 element names in 16 registers.

Hash: Redis's (MurmurHash64A, seed 0xadc83b19) of the English name. The low 4
bits pick the register, and the rank is 1 + the zero bits that follow them.
Estimate: Flajolet et al. (2007), Figure 3, with alpha_16 = 0.673.
Run: python3 elements.py > elements.json   (the figure's test reads it)
"""
import json, math, random

NAMES = """Hydrogen Helium Lithium Beryllium Boron Carbon Nitrogen Oxygen Fluorine Neon Sodium Magnesium
Aluminium Silicon Phosphorus Sulfur Chlorine Argon Potassium Calcium Scandium Titanium Vanadium Chromium
Manganese Iron Cobalt Nickel Copper Zinc Gallium Germanium Arsenic Selenium Bromine Krypton Rubidium
Strontium Yttrium Zirconium Niobium Molybdenum Technetium Ruthenium Rhodium Palladium Silver Cadmium
Indium Tin Antimony Tellurium Iodine Xenon Caesium Barium Lanthanum Cerium Praseodymium Neodymium
Promethium Samarium Europium Gadolinium Terbium Dysprosium Holmium Erbium Thulium Ytterbium Lutetium
Hafnium Tantalum Tungsten Rhenium Osmium Iridium Platinum Gold Mercury Thallium Lead Bismuth Polonium
Astatine Radon Francium Radium Actinium Thorium Protactinium Uranium Neptunium Plutonium Americium
Curium Berkelium Californium Einsteinium Fermium Mendelevium Nobelium Lawrencium Rutherfordium Dubnium
Seaborgium Bohrium Hassium Meitnerium Darmstadtium Roentgenium Copernicium Nihonium Flerovium Moscovium
Livermorium Tennessine Oganesson""".split()
assert len(set(NAMES)) == 118

M64 = (1 << 64) - 1


def murmur(data: bytes, seed=0xadc83b19, m=0xc6a4a7935bd1e995):
    h = (seed ^ (len(data) * m)) & M64
    whole = len(data) // 8 * 8
    for i in range(0, whole, 8):
        k = int.from_bytes(data[i:i + 8], "little") * m & M64
        k = (k ^ k >> 47) * m & M64
        h = (h ^ k) * m & M64
    if data[whole:]:
        h = (h ^ int.from_bytes(data[whole:], "little")) * m & M64
    h = (h ^ h >> 47) * m & M64
    return h ^ h >> 47


def place(name, p=4):
    v = murmur(name.encode())
    rest = v >> p | 1 << (64 - p)
    return v & (1 << p) - 1, (rest & -rest).bit_length()


def registers(names):
    M = [0] * 16
    for x in names:
        j, r = place(x)
        M[j] = max(M[j], r)
    return M


def estimate(M):
    m, empty = len(M), M.count(0)
    raw = 0.673 * m * m / sum(2.0 ** -x for x in M)
    return m * math.log(m / empty) if raw <= 2.5 * m and empty else raw


if __name__ == "__main__":
    rng = random.Random(4)
    cases = [NAMES, NAMES[10:], []] + [rng.sample(NAMES, k) for k in (1, 3, 8, 20, 40, 60, 80, 100, 110, 117)]
    print(json.dumps({
        "places": [place(x) for x in NAMES],
        "cases": [{"left": [NAMES.index(x) for x in c], "registers": registers(c), "estimate": estimate(registers(c))} for c in cases],
    }))
