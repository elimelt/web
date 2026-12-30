-- Two ways to give the four-table join a better order.
-- psql -d shop -f fixes.sql     (after shop.sql; counts, no times)
set max_parallel_workers_per_gather = 0;
set jit = off;

-- 1. Join the skewed pair first and let ANALYZE count the result.
create temp table phone_lines as
  select l.* from lines l
  join products p on p.id=l.product_id where p.category='phones';
analyze phone_lines;
explain (analyze,timing off,summary off)
  select sum(o.total) from customers c join orders o on o.cust_id=c.id
  join phone_lines l on l.order_id=o.id
  where c.country='NO';

-- 2. Fix the order by hand: join in the order written.
set join_collapse_limit=1;
explain (analyze,timing off,summary off)
  select sum(o.total) from customers c join orders o on o.cust_id=c.id
  join lines l on l.order_id=o.id join products p on p.id=l.product_id
  where c.country='NO' and p.category='phones';

-- 3. What the planner thought of the two joins at a guess of one customer.
reset join_collapse_limit;
explain select sum(o.total) from customers c join orders o on o.cust_id=c.id
  where o.placed > '2026-12-21' and c.country='NO'
  and c.currency='NOK' and c.language='nb';
set enable_nestloop = off;
explain select sum(o.total) from customers c join orders o on o.cust_id=c.id
  where o.placed > '2026-12-21' and c.country='NO'
  and c.currency='NOK' and c.language='nb';
