CREATE TABLE documents (doc TEXT);
INSERT INTO documents
SELECT json_object(
    'username', username,
    'orders', (
        SELECT json_group_array(json_object(
            'order_id', order_id, 'total_cents', total_cents))
        FROM orders WHERE orders.user_id = users.user_id),
    'groups', (
        SELECT json_group_array(json_object(
            'group_id', group_id, 'group_name', group_name))
        FROM user_groups JOIN groups USING (group_id)
        WHERE user_groups.user_id = users.user_id))
FROM users;
