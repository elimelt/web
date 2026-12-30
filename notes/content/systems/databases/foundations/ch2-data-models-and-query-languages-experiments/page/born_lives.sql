WITH RECURSIVE
in_usa (id) AS (
    SELECT place_id FROM places
    WHERE name = 'United States'
  UNION
    SELECT place_id FROM places
    JOIN in_usa ON places.within = in_usa.id
),
in_europe (id) AS (
    SELECT place_id FROM places
    WHERE name = 'Europe'
  UNION
    SELECT place_id FROM places
    JOIN in_europe ON places.within = in_europe.id
)
SELECT username FROM users
WHERE born_in IN (SELECT id FROM in_usa)
  AND lives_in IN (SELECT id FROM in_europe);
