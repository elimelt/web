-- before the new leader's first read, and
-- first in each transaction on other rows
UPDATE counter SET token = :token
 WHERE id = 1 AND token <= :token;

-- each write
UPDATE counter SET value = :value
 WHERE id = 1 AND token = :token;
