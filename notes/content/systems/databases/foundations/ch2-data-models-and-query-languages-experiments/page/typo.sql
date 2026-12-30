-- a field that no document has
SELECT count(*) FROM documents
WHERE doc ->> 'user_name' = 'martin';
--> 0

-- a column that the table doesn't have
SELECT count(*) FROM users
WHERE user_name = 'martin';
--> error: no such column: user_name
