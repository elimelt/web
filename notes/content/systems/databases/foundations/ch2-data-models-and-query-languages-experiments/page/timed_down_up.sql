-- MIXED in bench.py: down from one end, then up
WITH RECURSIVE
in_a(vertex_id) AS MATERIALIZED (
    SELECT vertex_id FROM vertices WHERE name = :a
  UNION
    SELECT e.tail_vertex
    FROM in_a CROSS JOIN edges e
    ON e.head_vertex = in_a.vertex_id
    WHERE e.label = 'within'),
born_in_a(person) AS MATERIALIZED (
    SELECT e.tail_vertex
    FROM in_a CROSS JOIN edges e
    ON e.head_vertex = in_a.vertex_id
    WHERE e.label = 'born_in'),
up(person, loc) AS (
    SELECT b.person, e.head_vertex
    FROM born_in_a b CROSS JOIN edges e
    ON e.tail_vertex = b.person
    WHERE e.label = 'lives_in'
  UNION ALL
    SELECT up.person, e.head_vertex
    FROM up CROSS JOIN edges e
    ON e.tail_vertex = up.loc
    WHERE e.label = 'within')
SELECT person FROM up WHERE loc = :b_id
