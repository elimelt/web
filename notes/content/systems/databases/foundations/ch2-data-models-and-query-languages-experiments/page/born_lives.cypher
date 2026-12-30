MATCH (who)-[:BORN_IN]->()
  -[:WITHIN*0..]->({name: 'United States'})
MATCH (who)-[:LIVES_IN]->()
  -[:WITHIN*0..]->({name: 'Europe'})
RETURN who.username
