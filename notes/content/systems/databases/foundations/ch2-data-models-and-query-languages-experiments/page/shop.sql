CREATE TABLE users (
    user_id INTEGER PRIMARY KEY,
    username TEXT UNIQUE,
    born_in INTEGER REFERENCES places (place_id),
    lives_in INTEGER REFERENCES places (place_id)
);
CREATE TABLE orders (
    order_id INTEGER PRIMARY KEY,
    user_id INTEGER REFERENCES users (user_id),
    total_cents INTEGER
);
CREATE TABLE groups (
    group_id INTEGER PRIMARY KEY,
    group_name TEXT UNIQUE
);
CREATE TABLE user_groups (
    user_id INTEGER REFERENCES users (user_id),
    group_id INTEGER REFERENCES groups (group_id),
    PRIMARY KEY (user_id, group_id)
);
CREATE TABLE places (
    place_id INTEGER PRIMARY KEY,
    name TEXT UNIQUE,
    within INTEGER REFERENCES places (place_id)
);
INSERT INTO places VALUES
    (1, 'North America', NULL), (2, 'Europe', NULL),
    (3, 'United States', 1), (4, 'United Kingdom', 2),
    (5, 'France', 2), (6, 'Portugal', 2),
    (7, 'Idaho', 3), (8, 'Washington', 3), (9, 'England', 4),
    (10, 'Ile-de-France', 5), (11, 'Lisbon', 6),
    (12, 'Boise', 7), (13, 'Seattle', 8), (14, 'Kent', 9),
    (15, 'London', 9), (16, 'Paris', 10), (17, 'Montmartre', 16);
INSERT INTO users VALUES
    (1, 'martin', 12, 17), (2, 'priya', 13, 15), (3, 'tom', 14, 11);
INSERT INTO orders VALUES
    (1, 1, 2500), (2, 1, 900), (3, 2, 4000), (4, 3, 1200);
INSERT INTO groups VALUES (1, 'devops'), (2, 'dba');
INSERT INTO user_groups VALUES (1, 1), (1, 2), (2, 1), (3, 2);
