-- A made-up shop with two properties that trip per-column statistics:
-- a customer's currency and language follow from the country, and 25 of
-- the 5,000 products (the phones) are 30% of everything sold.
-- psql -d shop -f shop.sql     (PostgreSQL 16, about a minute)
set client_min_messages = warning;
drop table if exists customers, orders, lines, products;

create table customers as
select id, 'country ' || country as country,
       'currency ' || country as currency,
       'language ' || country as language
from (select id, (id * 7919) % 50 as country
      from generate_series(1, 100000) id) x;
update customers set country = 'NO', currency = 'NOK', language = 'nb'
where country = 'country 7';

-- 10 orders per customer over two years, in no particular order
create table orders as
select row_number() over (order by hashint8(g)) as id,
       (g - 1) % 100000 + 1 as cust_id, (g * 31) % 900 + 100 as total,
       date '2026-12-28' - (hashint8(g + 5000000) & 1048575) % 730 as placed
from generate_series(1, 1000000) g order by hashint8(g);

create table products as
select id, case when id <= 25 then 'phones'
                else 'category ' || id % 99 end as category
from generate_series(1, 5000) id;

-- 3 lines per order; 3 lines in 10 are phones
create table lines as
select g as id, (g - 1) / 3 + 1 as order_id,
       case when hashint8(g + 9000000) & 1023 < 307
            then (hashint8(g) & 65535) % 25 + 1
            else (hashint8(g) & 1048575) % 4975 + 26 end as product_id
from generate_series(1, 3000000) g;

alter table customers add primary key (id);
alter table orders add primary key (id);
alter table products add primary key (id);
vacuum full analyze;
