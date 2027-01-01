**Title**
A login-server token is never replaced by a server-issued one

**Lens**: CON

**Status**: active

**Description**
When the client holds a token from the login server, nothing the database returns may overwrite it.
The database hands every connection a token of its own, and the client persists that token so an anonymous player keeps one identity across reloads.
That persistence is confined to the anonymous case: with a login server configured, the stored session belongs to the login server and the database's token is read but never written back.

**Rationale**
SpacetimeDB issues a token for the identity it connected as, and on transports that cannot set a websocket header it issues a second, short-lived one for the handshake alone.
Persisting either over the login server's token replaces a credential the module accepts with one it refuses, and the player is locked out until storage is cleared by hand.
The failure is delayed and silent: the session that overwrote the token keeps working, because the connection is already open, and the refusal appears on the next reload with nothing to connect it to its cause.
SpacetimeDB's own documentation warns about the same swap for the short-lived handshake token.

**Verification Description**
A unit test hands the persistence layer a login-server session and then a database-issued token, and expects the stored session to be unchanged.
The anonymous case is covered in the same test: with no login server configured, the database's token is stored and returned on the next boot.

## Relations

**Related**

- [SW-098](SW-098-the-client-signs-in-with-the-login-server-when-one-is-configured.md) — the flow that obtains the token this protects
