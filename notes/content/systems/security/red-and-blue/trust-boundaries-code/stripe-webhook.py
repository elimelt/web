signed_payload = "%d.%s" % (timestamp, payload)
expected_sig = cls._compute_signature(signed_payload, secret)
if not any(secure_compare(expected_sig, s) for s in signatures):
    raise SignatureVerificationError(
        cls._signature_error_message(header, str(payload), secret),
        header,
        payload,
    )

if tolerance and timestamp < time.time() - tolerance:
    raise SignatureVerificationError(
        "Timestamp outside the tolerance zone (%d)" % timestamp,
        header,
        payload,
    )

return True
