-- PINNED in bench.py: down from both ends
WITH RECURSIVE
in_a(vertex_id) AS MATERIALIZED (
    SELECT vertex_id FROM vertices WHERE name = :a
  UNION
    SELECT e.tail_vertex
    FROM in_a CROSS JOIN edges e
    ON e.head_vertex = in_a.vertex_id
    WHERE e.label = 'within'),
in_b(vertex_id) AS MATERIALIZED (
    SELECT vertex_id FROM vertices WHERE name = :b
  UNION
    SELECT e.tail_vertex
    FROM in_b CROSS JOIN edges e
    ON e.head_vertex = in_b.vertex_id
    WHERE e.label = 'within'),
born_in_a(vertex_id) AS MATERIALIZED (
    SELECT e.tail_vertex
    FROM in_a CROSS JOIN edges e
    ON e.head_vertex = in_a.vertex_id
    WHERE e.label = 'born_in'),
lives_in_b(vertex_id) AS MATERIALIZED (
    SELECT e.tail_vertex
    FROM in_b CROSS JOIN edges e
    ON e.head_vertex = in_b.vertex_id
    WHERE e.label = 'lives_in')
SELECT vertex_id FROM born_in_a
INTERSECT
SELECT vertex_id FROM lives_in_b
