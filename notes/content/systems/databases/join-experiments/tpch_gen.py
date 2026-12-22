"""A small TPC-H data generator, for the figures that need TPC-H tables.

DuckDB's dbgen was not available where these figures were built, so this
follows the column definitions of the TPC-H specification (version 3.0.1,
section 4.2.3) directly, with its own random stream: mulberry32 seeded with
SEED, the same generator the figures run in the browser. The distributions
(uniform ranges, the sparse order keys, the supplier formula, the date rules
for L_RETURNFLAG and L_LINESTATUS, customers whose key is a multiple of 3
having no orders) are the specification's; the individual rows differ from
dbgen's, which draws from its own streams.

Only the columns the figures use are generated. Values are drawn in one fixed
order, documented in generate(), so the browser's copy (column-sort-runs'
model.ts) reproduces the same rows.
"""

SEED = 20261222
SF = 0.01
N_CUSTOMER = int(150_000 * SF)    # 1,500
N_SUPPLIER = int(10_000 * SF)     # 100
N_PART = int(200_000 * SF)        # 2,000
N_ORDERS = int(1_500_000 * SF)    # 15,000
# Dates as days since 1992-01-01 (STARTDATE).
ORDER_LAST = 2405                 # ENDDATE (1998-12-31) minus 151 days = 1998-08-02
CURRENTDATE = 1263                # 1995-06-17

REGIONS = ["AFRICA", "AMERICA", "ASIA", "EUROPE", "MIDDLE EAST"]
NATIONS = [  # (name, regionkey), spec section 4.2.3
    ("ALGERIA", 0), ("ARGENTINA", 1), ("BRAZIL", 1), ("CANADA", 1), ("EGYPT", 4),
    ("ETHIOPIA", 0), ("FRANCE", 3), ("GERMANY", 3), ("INDIA", 2), ("INDONESIA", 2),
    ("IRAN", 4), ("IRAQ", 4), ("JAPAN", 2), ("JORDAN", 4), ("KENYA", 0),
    ("MOROCCO", 0), ("MOZAMBIQUE", 0), ("PERU", 1), ("CHINA", 2), ("ROMANIA", 3),
    ("SAUDI ARABIA", 4), ("VIETNAM", 2), ("RUSSIA", 3), ("UNITED KINGDOM", 3), ("UNITED STATES", 1),
]
INSTRUCTIONS = ["DELIVER IN PERSON", "COLLECT COD", "NONE", "TAKE BACK RETURN"]
MODES = ["REG AIR", "AIR", "RAIL", "SHIP", "TRUCK", "MAIL", "FOB"]

M32 = 0xFFFFFFFF


def mulberry32(seed):
    a = seed & M32

    def r():
        nonlocal a
        a = (a + 0x6D2B79F5) & M32
        t = ((a ^ (a >> 15)) * (1 | a)) & M32
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & M32)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return r


def generate(seed=SEED):
    """Returns dict of tables, each a dict of column lists.

    Draw order: every customer's nation; every supplier's nation; then per
    order: customer key (redrawn while a multiple of 3), order date, line
    count, and per line: part key, supplier index (0..3), quantity, discount,
    tax, ship offset, commit offset, receipt offset, the return flag draw
    (only when the receipt date is on or before CURRENTDATE), ship
    instruction, ship mode.
    """
    r = mulberry32(seed)

    def rint(lo, hi):
        return lo + int(r() * (hi - lo + 1))

    customer = {"c_custkey": list(range(1, N_CUSTOMER + 1)),
                "c_nationkey": [rint(0, 24) for _ in range(N_CUSTOMER)]}
    supplier = {"s_suppkey": list(range(1, N_SUPPLIER + 1)),
                "s_nationkey": [rint(0, 24) for _ in range(N_SUPPLIER)]}
    orders = {k: [] for k in ("o_orderkey", "o_custkey", "o_orderdate")}
    li = {k: [] for k in ("l_orderkey", "l_linenumber", "l_partkey", "l_suppkey", "l_quantity",
                          "l_discount", "l_tax", "l_shipdate", "l_commitdate", "l_receiptdate",
                          "l_returnflag", "l_linestatus", "l_shipinstruct", "l_shipmode")}
    S = N_SUPPLIER
    for i in range(N_ORDERS):
        okey = (i // 8) * 32 + i % 8 + 1          # sparse keys: 8 of every 32
        cust = rint(1, N_CUSTOMER)
        while cust % 3 == 0:
            cust = rint(1, N_CUSTOMER)
        odate = rint(0, ORDER_LAST)
        orders["o_orderkey"].append(okey)
        orders["o_custkey"].append(cust)
        orders["o_orderdate"].append(odate)
        for line in range(1, rint(1, 7) + 1):
            part = rint(1, N_PART)
            j = rint(0, 3)
            supp = (part + (j * ((S // 4) + (part - 1) // S))) % S + 1
            qty = rint(1, 50)
            disc = rint(0, 10)
            tax = rint(0, 8)
            ship = odate + rint(1, 121)
            commit = odate + rint(30, 90)
            receipt = ship + rint(1, 30)
            flag = ("R" if rint(0, 1) == 0 else "A") if receipt <= CURRENTDATE else "N"
            status = "O" if ship > CURRENTDATE else "F"
            instr = rint(0, 3)
            mode = rint(0, 6)
            for k, v in (("l_orderkey", okey), ("l_linenumber", line), ("l_partkey", part),
                         ("l_suppkey", supp), ("l_quantity", qty), ("l_discount", disc),
                         ("l_tax", tax), ("l_shipdate", ship), ("l_commitdate", commit),
                         ("l_receiptdate", receipt), ("l_returnflag", flag), ("l_linestatus", status),
                         ("l_shipinstruct", INSTRUCTIONS[instr]), ("l_shipmode", MODES[mode])):
                li[k].append(v)
    nation = {"n_nationkey": list(range(25)), "n_name": [n for n, _ in NATIONS],
              "n_regionkey": [rg for _, rg in NATIONS]}
    region = {"r_regionkey": list(range(5)), "r_name": REGIONS}
    return {"customer": customer, "supplier": supplier, "orders": orders, "lineitem": li,
            "nation": nation, "region": region}


if __name__ == "__main__":
    t = generate()
    for name, cols in t.items():
        print(name, len(next(iter(cols.values()))))
