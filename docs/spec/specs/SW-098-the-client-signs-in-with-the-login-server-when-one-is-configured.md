**Title**
The client signs in with the login server when one is configured

**Lens**: SW

**Status**: active

**Description**
The client decides at boot, from build-time configuration alone, whether this build has a login server.
With none configured it connects with no token at all, which is how local development and the integration suite run.
With one configured it presents the login server's access token on every connection, and refuses to connect without one: it sends the player to the login server, takes the authorization code back from the redirect, exchanges it for a token, and only then opens the websocket.
A connection refused by the module is reported to the player as a refusal rather than as a disconnect, because the two are indistinguishable at the transport.

**Rationale**
The module's gate accepts a connection only when its token names an allowed issuer and this audience, so a build that cannot obtain such a token cannot play on a server with login turned on.
Nothing in the transport distinguishes "you are not signed in" from "the server is down": the refusal arrives as an abnormal websocket close, whose code and reason the SDK does not surface, so a client that waits for an error message waits forever.
Configuration decides rather than detection, because the alternative is to connect anonymously, be refused, and then sign in — which mints an anonymous identity on every boot and teaches the player that the game is broken.
The token presented is the access token, because that is the credential an OIDC provider issues for calling something; the identity token is an assertion to this client about the sign-in and is not meant to be sent on to a third party.
Both would satisfy the gate as the realm is configured today — measured, not assumed — so the choice rests on what each token is for rather than on what the server happens to accept.

**Verification Description**
Unit tests drive the boot decision over its inputs: no login server configured, a configured one with no stored session, a redirect carrying an authorization code, a redirect carrying an error, and a stored token that has expired.
A configuration naming an issuer that the module's allowlist could not match — a trailing slash, a missing scheme — is rejected at startup rather than carried into a connection that would be refused.
The live path is proven against the deployed login server: a real browser sign-in yields a token whose issuer and audience match the module's configuration, and a connection carrying it is admitted by a module with login turned on.

## Relations

**Related**

- [CON-054](CON-054-a-connection-must-carry-a-token-from-an-allowed-issuer-for-this-audience.md) — the gate this token has to satisfy
- [CON-055](CON-055-a-login-server-token-is-never-replaced-by-a-server-issued-one.md) — what must not happen to the token once it is held
