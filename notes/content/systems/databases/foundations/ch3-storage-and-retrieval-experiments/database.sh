db_set() { echo "$1,$2" >> database; }

db_get() { grep "^$1," database | tail -n 1 | cut -d, -f2-; }
