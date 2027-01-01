**Title**
The issuer allowlist is operator configuration, not a literal in the module

**Lens**: ARCH

**Status**: active

**Description**
`CON-054`'s allowlist, audience and on/off switch live in `content/config.json` under `auth`, alongside the other server-operator tunables (`ARCH-010`), and are validated by `content/validateConfig.ts` like everything else there.
`requireLogin` defaults to `false`, and with it off the module accepts a connection carrying no token at all.
That is what local development does: `pnpm db:start` with `pnpm ui:start` connects without credentials and SpacetimeDB mints an anonymous identity for it.
Turning login on with an empty `allowedIssuers`, or without an `audience`, is a configuration error and refuses to start the module, per `CON-016`.

**Rationale**
The obvious implementation is a constant in `index.ts` naming the production issuer, and it would make local development impossible.
The only token available there is the one SpacetimeDB issues itself, whose issuer is the local host, so a hardcoded check would refuse every developer on their first connection and leave the game unplayable offline.
Keeping it in config also puts the deployment decision where the person making it can see it: an operator reading `config.json` can tell whether this database is open, and a reviewer can see it in a diff, instead of both inferring it from a bundled constant.
The "on but unconfigured refuses to start" rule exists because that failure is otherwise silent and backwards — `requireLogin: true` with an empty allowlist rejects every player, which reads as a Keycloak outage rather than a typo.

**Verification Description**
Unit tests against the config schema expect `auth` to default to login off, expect `requireLogin: true` with an empty `allowedIssuers` or a blank `audience` to fail validation with a message naming the field, and expect a well-formed `auth` block to parse.
An issuer with a trailing slash is expected to be rejected, because `iss` is compared by exact string.
Reviewed by confirming that no issuer URL appears as a literal anywhere under `spacetimedb/src`.

## Relations

**Related**

- [CON-054](CON-054-a-connection-must-carry-a-token-from-an-allowed-issuer-for-this-audience.md) — the check this configures
- [ARCH-010](ARCH-010-config-json-is-operator-tunable-cards-and-equipment-json-are-content.md) — the file it belongs in
- [CON-016](CON-016-an-invalid-config-refuses-to-start-the-module.md) — how a bad `auth` block fails
