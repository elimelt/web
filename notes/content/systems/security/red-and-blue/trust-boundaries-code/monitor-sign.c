/*
 * KEX signature request: the data to sign must be the hash
 * of the supplied exchange hash input, and the hostkey (K_S)
 * in the hash input must match the host key from the request.
 * The first such hash becomes the session ID that user
 * authentication signatures are bound to, so it must not be
 * an arbitrary value from the unprivileged process.
 */
if (hash_alg >= SSH_DIGEST_MAX ||
    ssh_digest_bytes(hash_alg) != datlen)
	fatal_f("bad hash algorithm %u for data length %zu",
	    hash_alg, datlen);
if ((r = ssh_digest_buffer(hash_alg, hash_input,
    hash, sizeof(hash))) != 0)
	fatal_fr(r, "calculate exchange hash");
if (memcmp(p, hash, datlen) != 0)
	fatal_f("exchange hash mismatch");
if ((r = sshbuf_skip_string(hash_input)) != 0 || /* V_C */
    (r = sshbuf_skip_string(hash_input)) != 0 || /* V_S */
    (r = sshbuf_skip_string(hash_input)) != 0 || /* I_C */
    (r = sshbuf_skip_string(hash_input)) != 0 || /* I_S */
    (r = sshkey_froms(hash_input, &pubkey)) != 0) /* K_S */
	fatal_fr(r, "parse exchange hash input");
if (get_hostkey_index(pubkey, 1, ssh) != keyid)
	fatal_f("exchange hash hostkey mismatch");
sshkey_free(pubkey);
