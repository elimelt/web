-- one table for each kind of thing
SELECT username
FROM users
JOIN user_groups USING (user_id)
JOIN groups USING (group_id)
WHERE group_name = 'devops';

-- one JSON document for each user
SELECT doc ->> 'username'
FROM documents, json_each(doc, '$.groups') AS g
WHERE g.value ->> 'group_name' = 'devops';
