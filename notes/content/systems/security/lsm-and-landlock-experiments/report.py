import csv, os, time

rows = csv.reader(open("data.csv"))
total = sum(int(n) for day, n in rows)
saved = time.localtime(os.stat("data.csv").st_mtime)

with open("out/report.txt", "w") as out:
    out.write(time.strftime("%a %H:%M", saved))
    out.write(f", total {total}\n")
