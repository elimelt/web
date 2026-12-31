/*
 * If the user did not have a valid SCRAM secret, we still go through the
 * motions with a mock one, and fail as if the client supplied an
 * incorrect password.  This is to avoid revealing information to an
 * attacker.
 */
if (!got_secret)
{
	mock_scram_secret(state->port->user_name, &state->hash_type,
					  &state->iterations, &state->key_length,
					  &state->salt,
					  state->StoredKey, state->ServerKey);
	state->doomed = true;
}

/* [cut] */

ctx = pg_cryptohash_create(hash_type);
if (pg_cryptohash_init(ctx) < 0 ||
	pg_cryptohash_update(ctx, (const uint8 *) username, strlen(username)) < 0 ||
	pg_cryptohash_update(ctx, (const uint8 *) mock_auth_nonce, MOCK_AUTH_NONCE_LEN) < 0 ||
	pg_cryptohash_final(ctx, sha_digest, key_length) < 0)
