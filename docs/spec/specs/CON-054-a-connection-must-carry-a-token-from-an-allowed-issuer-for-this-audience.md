**Title**
A connection must carry a token from an allowed issuer, for this audience

**Lens**: CON

**Status**: active

**Description**
When the operator has turned login on, `clientConnected` refuses the connection unless its JWT is present, its `iss` claim appears in the operator's allowlist, and its `aud` claim contains the configured audience.
Any of the three failing is a refusal rather than a downgrade: there is no anonymous fallback once login is required.
Internal senders are exempt, because a scheduled reducer calls as the database itself and carries no JWT at all, so checking one would stop every timer in the module.

**Rationale**
SpacetimeDB verifies a token's signature against the issuer named in that token's own `iss` claim, then computes `Identity` from `iss` and `sub`.
That makes any OIDC provider on the internet a valid way in: a Google or GitHub token is correctly signed, so the host accepts it and mints a perfectly good identity from it.
The host also does not check `aud` at all, so a token another application issued for itself is equally acceptable.
Neither is a defect — SpacetimeDB's documentation states both and says restricting issuers is the module's job — but it does mean the module is the only place "only our players may connect" can be expressed.
Without it, publishing the database to the internet hands an account to anyone holding any OIDC token.

**Verification Description**
Integration tests connect to a published module and expect a refusal for a connection with no JWT, for one whose `iss` is absent from the allowlist even though its signature verifies, and for one whose `aud` omits the configured audience even though its `iss` is allowed.
A connection satisfying all three is expected to succeed, and a scheduled reducer is expected to keep running without a JWT.
A unit test covers the same matrix against the predicate directly, including the case where login is turned off and a tokenless connection is accepted.

## Relations

**Related**

- [ARCH-021](ARCH-021-the-issuer-allowlist-is-operator-config-not-a-literal.md) — where the allowlist lives, and why it is not a literal
- [CON-016](CON-016-an-invalid-config-refuses-to-start-the-module.md) — turning login on without an issuer refuses to start
