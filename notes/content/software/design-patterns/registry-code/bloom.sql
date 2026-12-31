//@ from postgres/postgres REL_18_7 contrib/bloom/bloom--1.0.sql PostgreSQL
//@ lines 6-12
CREATE FUNCTION blhandler(internal)
RETURNS index_am_handler
AS 'MODULE_PATHNAME'
LANGUAGE C;

-- Access method
CREATE ACCESS METHOD bloom TYPE INDEX HANDLER blhandler;
