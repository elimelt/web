bool OriginIsAllowedToClaimRelyingPartyId(
    const std::string& claimed_relying_party_id,
    const url::Origin& caller_origin) {
  // [...]
  // The RP ID must be equal to, or a registrable suffix of, the caller origin's
  // effective domain.
  // https://www.w3.org/TR/2021/REC-webauthn-2-20210408/#relying-party-identifier
  if (caller_origin.host() == claimed_relying_party_id) {
    return true;
  }

  if (!caller_origin.DomainIs(claimed_relying_party_id)) {
    return false;
  }

  // [...]
  // The claimed RP ID must be strictly longer than the caller's public suffix.
  // The "is a registrable domain suffix of" algorithm in HTML rejects when the
  // suffix lies inside the host's own public suffix. For example, a page on
  // "foo.up.railway.app" (where "up.railway.app" is on the PSL) must not be
  // able to claim "railway.app" (which itself is a registrable domain).
  GURL caller_gurl = caller_origin.GetURL();
  const std::optional<size_t> caller_registry_length =
      net::registry_controlled_domains::GetRegistry(
          caller_gurl,
          net::registry_controlled_domains::INCLUDE_UNKNOWN_REGISTRIES,
          net::registry_controlled_domains::INCLUDE_PRIVATE_REGISTRIES)
          .transform(&std::string_view::size);
  if (!caller_registry_length.has_value() || *caller_registry_length == 0 ||
      claimed_relying_party_id.size() <= *caller_registry_length) {
    return false;
  }

  return true;
}
