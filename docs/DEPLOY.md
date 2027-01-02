# Deploying spiritbound

SpacetimeDB runs natively on a 64-bit Raspberry Pi — the release ships
`spacetime-aarch64-unknown-linux-gnu.tar.gz`, so no Docker is needed on the
host.
Docker stays a local development convenience only.

> This file is published, so it describes **what to do**, not what any
> particular network is.
> Addresses, hardware, the shape of whatever sits in front of the host and the
> state of a given deployment belong in a file on that host, outside this
> repository.
> Where something here says "the host" or `<placeholder>`, that is deliberate.

## Before you build

A checkout, Node 24 and pnpm — nothing else.
In particular no SpacetimeDB install: `build:release` fetches the binaries it
ships.

```sh
git clone git@github.com:bbortt/spiritbound.git
cd spiritbound
corepack enable   # pnpm 11.25.0, pinned as packageManager in package.json
pnpm install
```

Docker is only needed for the local development database (`pnpm db:start`) and
for regenerating client bindings (`pnpm spacetime:generate`).
A release build uses neither, so the Pi never needs it.

## What the build produces

`pnpm run build:release` writes everything into `dist/`:

| path                              | what it is                                 |
| --------------------------------- | ------------------------------------------ |
| `dist/client/`                    | the static site, database URI baked in     |
| `dist/module/bundle.js`           | the module to publish                      |
| `dist/bin/spacetimedb-standalone` | the database server                        |
| `dist/bin/spacetimedb-cli`        | publishes the module, queries the database |
| `dist/README.md`                  | this file                                  |

The two binaries are fetched from the SpacetimeDB release matching the
installed `spacetimedb` SDK — the one the module was just bundled against.
That pairing is not optional: a module bundled by a newer SDK than the server
running it is rejected at publish time as `invalid bsatn module def`.

## Build

The URI is required, because vite bakes it into the bundle at build time and a
build that silently kept `ws://localhost:3000` would ship a client only its own
build machine could use.

```sh
VITE_DB_URI=wss://play.example.com pnpm run build:release
```

Set `VITE_AUTH_ISSUER` to the login server's issuer URL for a build that signs
players in.
It is as load-bearing as the database URI and fails the same way: unset means
"this build has no login server", so the client connects with no token at all,
and against a module with the gate on every player is refused.
The value is the realm URL with **no** trailing slash, because it is compared
with the token's `iss` by exact string:

```sh
VITE_DB_URI=wss://play.example.com \
  VITE_AUTH_ISSUER=https://auth.example.com/realms/spiritbound \
  pnpm run build:release
```

Set `VITE_AUTH_CLIENT_ID` too if the OIDC client is not `spiritbound-client`;
it has to match both the realm's client and the module's `auth.audience`.
The client takes no redirect URI: it returns the player to the origin the page
was served from, which the realm must allow in its `redirectUris`.

Set `VITE_DB_NAME` as well if the database is published under something other
than `spiritbound`, `SKIP_CLI=1` to skip the 70 MB binary download, `OUT` to
write somewhere other than `dist/`, and `TARGET` when the build machine is not
the deploy host — building on an x86_64 laptop for the Pi needs
`TARGET=aarch64-unknown-linux-gnu`, or the binaries fail with `Exec format
error`.

On the host, keep the release separate from the things it must never take with
it:

```text
/srv/spiritbound/app/      <- client + module, replaced every deploy
/srv/spiritbound/bin/      <- the two binaries, replaced only on an SDK bump
/srv/spiritbound/data/     <- the database
/srv/spiritbound/secrets/  <- the identity keys
```

Create it once **on the Pi**, owned by the user you deploy as — `/srv` is
root-owned, and rsync creates only the last path component, so the first deploy
fails without this:

```sh
sudo mkdir -p /srv/spiritbound/{app,bin,data,secrets}
sudo chown -R "$USER" /srv/spiritbound
```

Everything else in this section runs on the build machine.

```sh
host=pi@raspberrypi.local
rsync -a dist/bin/ "$host":/srv/spiritbound/bin/   # first deploy, then SDK bumps
rsync -a --delete --exclude bin/ dist/ "$host":/srv/spiritbound/app/
```

The binaries live outside the `--delete` target on purpose.
Syncing them together with the client would mean a `SKIP_CLI=1` build — which
leaves `dist/bin/` empty — deletes the running server from the host, and the
systemd unit never comes back.

Only rsync after a build that succeeded.
The script stages into `dist.partial` and moves it into place at the end, so a
failed build leaves the previous `dist/` alone rather than a half-written one.

### Without rsync (Windows)

Windows has no `rsync`, but it ships OpenSSH, whose `scp` transfers over SFTP.
These commands replace the two `rsync` calls above, one for one.
They use Bash syntax, so run them in Git Bash.

The binaries, on the first deploy and then on SDK bumps:

```sh
host=pi@raspberrypi.local
ssh "$host" 'mkdir -p /srv/spiritbound/bin.partial' &&
  scp dist/bin/spacetimedb-standalone dist/bin/spacetimedb-cli "$host":/srv/spiritbound/bin.partial/ &&
  ssh "$host" 'cd /srv/spiritbound && chmod 755 bin.partial/* && mv -f bin.partial/* bin/ && rmdir bin.partial'
```

The client and the module, on every deploy:

```sh
host=pi@raspberrypi.local
ssh "$host" 'rm -rf /srv/spiritbound/app.partial && mkdir /srv/spiritbound/app.partial' &&
  scp -r dist/client dist/module dist/README.md "$host":/srv/spiritbound/app.partial/ &&
  ssh "$host" 'cd /srv/spiritbound && chmod -R u=rwX,go=rX app.partial && rm -rf app && mv app.partial app'
```

Do not copy straight into `bin/` or `app/`.
`scp` cannot overwrite a binary that is running (`Text file busy`), and it never deletes, so old client bundles would pile up.
The `chmod` is there because Windows has no Unix permissions to send along.

## Generate the identity keys, once

`spacetimedb-standalone` refuses to start without an ES256 keypair — it exits
with `cannot omit --jwt-{pub,priv}-key-path when those options are not specified
in config.toml`.
It signs every player identity token with that key, so generate it once, outside
the directory you rsync into, and back it up:

```sh
cd /srv/spiritbound/secrets
umask 077   # before the first key exists, not after
openssl ecparam -name prime256v1 -genkey -noout -out sec1.pem
openssl pkcs8 -topk8 -nocrypt -in sec1.pem -out jwt-priv.pem
openssl ec -in sec1.pem -pubout -out jwt-pub.pem
rm sec1.pem && chmod 600 jwt-priv.pem
```

Replacing that private key later invalidates every token already issued.
The client stores its token in the browser, so each player would come back as a
brand-new identity with no characters — the same damage as a wipe.

## Run the database

```sh
/srv/spiritbound/bin/spacetimedb-standalone start \
  --listen-addr 127.0.0.1:3000 \
  --data-dir /srv/spiritbound/data \
  --jwt-priv-key-path /srv/spiritbound/secrets/jwt-priv.pem \
  --jwt-pub-key-path /srv/spiritbound/secrets/jwt-pub.pem \
  --page_pool_max_size 1073741824
```

`--data-dir` is what makes the data survive a restart; without it, or with
`--in-memory`, every character is gone on the next boot.
`--listen-addr 127.0.0.1:3000` keeps the database off the network, because the
reverse proxy below is what should be exposed.
`--page_pool_max_size` defaults to 8 GiB, which is more than a Pi has — the
value above caps it at 1 GiB and must stay a multiple of 64 KiB.

The repository ships that command as a systemd unit,
`deploy/spiritbound-db.service`, so the database comes back after a reboot.
It runs as its own `spiritbound` user, which owns the data directory and the keys and nothing else.
The unit can write only to `/srv/spiritbound/data`.

On the build machine, from the checkout:

```sh
scp deploy/spiritbound-db.service pi@raspberrypi.local:/tmp/
```

On the Pi:

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin spiritbound
sudo chown -R spiritbound: /srv/spiritbound/data /srv/spiritbound/secrets
sudo install -m 644 /tmp/spiritbound-db.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now spiritbound-db
```

From then on the keys are readable only with `sudo`, so back them up that way.
`journalctl -u spiritbound-db` shows why it will not start; a permission error there is the unit's sandbox, and `ReadWritePaths` is where to widen it.

## Publish the module

```sh
/srv/spiritbound/bin/spacetimedb-cli publish \
  --server http://127.0.0.1:3000 \
  -j /srv/spiritbound/app/module/bundle.js \
  spiritbound
```

The name has to match `VITE_DB_NAME` from the build.
On a database that already exists this updates the module in place; see
_Breaking changes and wipes_ below for when it will refuse.

Do not add `--anonymous --no-config` here, however tempting it looks for a
headless host.
Those flags throw the identity away after the call, so the first publish creates
the database and the second one fails with
`403 Forbidden: … is not authorized to perform action on database …: update
database` — recoverable only by wiping.
Without them the CLI creates an identity on first use, and the very first
publish is interactive:

```text
You are not logged in. Would you like to log in with spacetimedb.com? [Y/n] n
Are you sure you want to continue? [y/N] y
```

Answer `n` and then `y` for a self-hosted database.
Note that the default on the first prompt is **yes**, so a bare Enter starts a
browser login that a headless Pi cannot complete.

The identity this creates is server-issued, and the CLI's own warning is worth
repeating: it works only on this server, it owns every database it publishes,
running `spacetime login` later **discards its token and takes your access to
those databases with it**, and a lost server-issued token cannot be recovered.
So `~/.config/spacetime/cli.toml` belongs in the same backup as the JWT keys,
and `login` is not a command to run idly on that host.

If you would rather own the database with a spacetimedb.com account, log in
from your laptop and pass the token with
`spacetimedb-cli login --token <token>` on the Pi — the publish then runs
non-interactively.

## Serve the client

The client is static files, so any web server will do.
Serving it from the same origin as the database avoids both mixed content and
CORS, and every call the SDK makes sits under `/v1/` — the subscribe socket at
`/v1/database/<name>/subscribe`, plus `/v1/identity/websocket-token` for a
returning player with a stored token.

Forward **those two paths and no more**.
An earlier version of this document said to keep the matcher at `/v1/*`, which
is wrong in a way that matters now that the server is about to be public:
`/v1/` also carries `POST /v1/identity`, which mints an anonymous identity, and
`PUT /v1/database/<name>`, which publishes a module.
Exposed together they let a stranger host their own database on this Pi, using
the memory and disk the game needs — `scripts/publish-module.mjs` does exactly
that sequence locally, and nothing about it requires being local.

The warning that prompted the wildcard still stands, though: narrowing to the
socket path _alone_ logs out everyone holding a token, because
`/v1/identity/websocket-token` is how a returning player trades it in.
Both paths, neither more nor fewer.
Those two are all the SDK builds, checked against `spacetimedb` 2.19.0 rather
than assumed.

The repository ships that configuration as `deploy/Caddyfile`, with the real
hostnames rather than a placeholder, because the login server's hostname is
permanent and cannot be one:

```sh
sudo install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

> **Not until the published module enforces the gate.**
> This file's game-host block proxies `/v1/database/*/subscribe` to the
> database.
> The module does now check `iss` and `aud`, but `content/config.json` ships
> `auth.requireLogin` as `false`, so a module published from an unedited tree
> still hands an anonymous identity to anyone who asks.
> What decides this is the setting in the bundle you published, not that the
> code exists ([#214](https://github.com/bbortt/spiritbound/issues/214)).
> Until that setting is `true`, serve the auth hostname and leave the game
> hostname returning 503 — Keycloak is meant to be public, the database is not.
> Certificates still issue for both, because Caddy obtains them per hostname
> regardless of what each one serves.

Then the build URI is simply `wss://spiritbound.timon-borter.ch` — same host,
same port, no second certificate for the game itself.

A page served over `https` cannot open a `ws://` socket; browsers block it as
mixed content.
So the client and the database both need TLS, which is the main reason to put
them behind one origin.
It is also why the client never needs port 3000 from outside: the socket is a
path on the same origin, and Caddy proxies it to loopback.

### TLS has to terminate on the host, not in front of it

If another reverse proxy sits between the internet and this host — which is
common, and is the case here — it must pass the TCP connection through for
these two hostnames, routed by SNI, rather than decrypting and re-proxying
them.

Three things depend on that.
Caddy here can only hold the certificates if it sees the TLS handshake.
The path allowlist below is only worth having if it sits beside the services it
protects rather than on another machine.
And a second proxy would rewrite `X-Forwarded-Proto`, leaving Keycloak to build
redirect URLs on the wrong scheme, which breaks the login flow in a way that
looks like a Keycloak fault.

Confirmed in production rather than assumed: both certificates were issued
through **`tls-alpn-01`**, after which the auth hostname served its discovery
document over HTTPS while `/admin/` answered 404.
Because TLS-ALPN-01 runs over 443, the certificates do not depend on port 80
reaching this host at all ([#91](https://github.com/bbortt/spiritbound/issues/91)).

The same test settled the other question this design rests on: **the host can
reach its own public issuer URL.** Fetching
`https://auth.spiritbound.timon-borter.ch/realms/spiritbound/.well-known/openid-configuration`
from the host, and from inside a container, both answered 200 with the right
issuer and a JWKS offering RS256.
Behind one router that needs hairpin NAT, or an `/etc/hosts` entry.
That is exactly the fetch SpacetimeDB makes before it will verify a token, so
the hairpin concern raised earlier in this file is resolved for this network.

## The login server

Players will authenticate against Keycloak, and the game module will trust the
verified identity in the token rather than any credential
([#214](https://github.com/bbortt/spiritbound/issues/214)).

> **Login is not enforced by default, so do not expose this host believing it is.**
> Everything below stands Keycloak up and locks the proxy down, which is the
> first half of #214.
> The second half is in the tree: `clientConnected` refuses a connection whose
> token is absent, or whose `iss` or `aud` is not ours, and the client signs in
> with the login server when it is built with `VITE_AUTH_ISSUER`.
> It still ships switched off, because the flag lives in the tracked
> `content/config.json` and a development checkout has to connect without a
> login server at all.
> While it is off, anyone reaching `/v1/database/spiritbound/subscribe` gets an
> anonymous identity and can call reducers, and a token from an unrelated OIDC
> provider is not turned away either.
> Forward 80 and 443 once **all three** of these hold, not before:
>
> 1. the published module has `auth.requireLogin` set to `true`,
> 2. the deployed client was built with `VITE_AUTH_ISSUER`, and
> 3. the realm's client lists this site's origin in its `redirectUris`.
>
> Any one of them missing is a server that refuses every player, or one that
> accepts everybody — and the first is the failure you would rather have.

**The issuer URL is permanent.**
It is `https://auth.spiritbound.timon-borter.ch/realms/spiritbound`, and
SpacetimeDB computes each player's `Identity` from the exact `iss` and `sub`
strings in their token.
Rename the host or the realm afterwards and every player's identity changes,
which is a wipe wearing a different hat.
Neither string is a placeholder, and neither is safe to tidy up later.

The Pi also has to reach that hostname _itself_, because SpacetimeDB fetches
`{iss}/.well-known/openid-configuration` and the JWKS from the issuer rather
than taking the browser's word for them.
Behind one router that means hairpin NAT, or an `/etc/hosts` entry pointing
`auth.spiritbound.timon-borter.ch` at `127.0.0.1`.
Without it, every connection fails as unauthorized and nothing in the log says
why.

### Build the image

```sh
docker build -t spiritbound-auth:local deploy/keycloak
```

Built on the Pi, natively, because the official image is multi-arch but the
build is not cross-architecture here.
The base image is pinned by digest: quay republishes a patch tag as rebuilds
land beside it, so a tag-only pin still moves.
`node scripts/ensure-keycloak-image-pin.mjs` fails the lint job if a reference
ever loses its digest, and runs in CI for exactly that reason.

The build runs `kc.sh build` with the database vendor fixed, so the server
starts `--optimized` and skips re-augmenting itself on every boot.
On aarch64 that augmentation is slow enough to be worth removing once.

### Configure it

The database lives on another machine on the LAN, and its password does not
belong in the repository.
The unit reads an environment file instead:

```sh
mkdir -p ~/.config/spiritbound
[ -e ~/.config/spiritbound/auth.env ] ||
  install -m 600 /dev/null ~/.config/spiritbound/auth.env
chmod 600 ~/.config/spiritbound/auth.env
```

The guard is not pedantry.
`install -m 600 /dev/null <path>` truncates whatever is already there, so the
plain form would empty a populated file — silently, with no backup — the moment
anyone re-ran this section to fix the mode.
Keycloak would then start with no `KC_DB_*` values and fail closed, and the
password would have to come from wherever else you kept it.

Mode 600 is the point of that command, not decoration.
The file holds the database password and the bootstrap admin's, and a default
`umask` leaves it readable by every other account on the host.
It also sits outside any checkout on purpose, so that no `.gitignore` entry is
all that stands between it and a careless `git add -A`.

```text
KC_DB_URL_HOST=<host on the LAN>
KC_DB_URL_DATABASE=keycloak
KC_DB_USERNAME=keycloak
KC_DB_PASSWORD=<password>
KC_BOOTSTRAP_ADMIN_USERNAME=<admin>
KC_BOOTSTRAP_ADMIN_PASSWORD=<password>
```

The two bootstrap variables create the first admin account and are only read
while no admin exists.
Remove them from the file once you have logged in and made a proper account,
because they are a standing password in plain text otherwise.

The database has to exist and be reachable before Keycloak starts, and it is on
a machine this Pi does not control.
`RestartSec=30` in the unit is deliberate: retrying every five seconds against
a box that is switched off produces nothing but log volume.

### Run it

Unlike `spiritbound-db.service`, this is a **user** unit.
Docker on this host is rootless and its socket lives in the user's runtime
directory, so a system unit cannot reach it.

```sh
mkdir -p ~/.config/systemd/user
install -m 644 deploy/keycloak/spiritbound-auth.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now spiritbound-auth
loginctl enable-linger "$USER"
```

`enable-linger` is what keeps the container running when no session is open;
without it the login server stops the moment you log out.
`journalctl --user -u spiritbound-auth` shows why it will not start.

Keycloak is published on `127.0.0.1:8080` only, so Caddy is its single public
surface, exactly as it is the database's.
Never forward 8080.

### Reaching the admin console

`deploy/Caddyfile` proxies `/realms/spiritbound/*` and `/resources/*`, and
answers 404 for everything else.
That is not tidiness: with the whole host proxied, `/admin/master/console/`
answers 200 from the internet, and so does
`/realms/master/protocol/openid-connect/token`, which is where someone would
guess the bootstrap admin's password.
One success there hands over the realm, its users and its signing keys — and
with the signing keys, the ability to mint a token for any player's identity.
Both were checked against a running container, not assumed.

So the admin console is reached through loopback:

```sh
ssh -L 8080:127.0.0.1:8080 pi@raspberrypi.local
# then open http://localhost:8080/admin/
```

This only works because the unit also sets
`KC_HOSTNAME_ADMIN=http://localhost:8080`.
With `KC_HOSTNAME` alone the console builds its own URLs on the public
hostname, where Caddy answers 404, so the tunnel would load a console that
immediately sends the browser somewhere unreachable — and with registration
disabled, nobody could create a player at all.

Use `localhost`, not `127.0.0.1`.
Keycloak matches `KC_HOSTNAME_ADMIN` against the `Host` header, so
`http://127.0.0.1:8080/admin/` answers 404 while `http://localhost:8080/admin/`
redirects into the console.
That one cost a verification round to find.

Measured over such a tunnel: `/admin/` redirects to the console on `localhost`,
and the console's own config carries `authUrl: http://localhost:8080`.

But **the web console's login form has never actually been driven here**, and
that page also carries `authServerUrl: https://auth.spiritbound.timon-borter.ch`
alongside the localhost one.
If the adapter reaches for the second, the login bounces to a URL Caddy answers
404 for.
This Pi cannot run Chromium — `libatk-1.0.so.0` is missing — so the question was
not settled, and it is recorded here rather than quietly assumed.

The admin **API** over the same tunnel is verified, and it does everything this
file asks of the admin console.
Get a token, then use it:

```sh
# Typed in, not read from auth.env: this has to keep working after the
# bootstrap variables are deleted, and it has to run at either end of the
# tunnel, where that file may not exist at all.
read -r  -p 'Keycloak admin username: ' KC_ADMIN
read -rs -p 'Keycloak admin password: ' KC_ADMIN_PW; echo

T=$(printf '%s' "$KC_ADMIN_PW" |
  curl -sf -X POST http://localhost:8080/realms/master/protocol/openid-connect/token \
    -d grant_type=password -d client_id=admin-cli \
    --data-urlencode "username=$KC_ADMIN" \
    --data-urlencode 'password@-' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).access_token')
unset KC_ADMIN_PW

# The token is a credential too, and `-H "Authorization: …"` is argv.
H=$(mktemp); chmod 600 "$H"
printf 'Authorization: Bearer %s\n' "$T" > "$H"; unset T

# Brute-force protection on master, which realm-spiritbound.json cannot set
printf '%s' '{"realm":"master","bruteForceProtected":true,"failureFactor":10,"permanentLockout":false}' |
  curl -sf -X PUT -H @"$H" -H 'Content-Type: application/json' \
    --data @- http://localhost:8080/admin/realms/master

# A player, since registration is disabled
read -r  -p 'New player username: ' PLAYER
read -rs -p 'New player password: ' PLAYER_PW; echo
PLAYER="$PLAYER" PLAYER_PW="$PLAYER_PW" node -e '
  process.stdout.write(JSON.stringify({
    username: process.env.PLAYER, enabled: true,
    credentials: [{ type: "password", value: process.env.PLAYER_PW, temporary: false }],
  }))' |
  curl -sf -X POST -H @"$H" -H 'Content-Type: application/json' \
    --data @- http://localhost:8080/admin/realms/spiritbound/users
unset PLAYER_PW

rm -f "$H"
```

Every awkward thing about that block is load-bearing.

**Nothing secret goes in `argv`.**
`/proc/<pid>/cmdline` is world-readable, so `-d password=…`, `-H "Authorization:
Bearer …"` and `--data '{"…password…"}'` all hand the secret to any other
account on the host — which would undo the point of keeping `auth.env` at mode 600.
Passwords go over stdin, the bearer token goes in a mode-600 header file
read with `-H @file`, and the JSON body arrives through `--data @-`.
The
player's password reaches `node` through the environment rather than arguments,
because `/proc/<pid>/environ` is readable only by its owner while `cmdline` is
readable by everyone.

**`-d` does not URL-encode.**
Measured against an echo server: a password of `p@ss&w%2Bord+with spaces` sent
as `-d` data is parsed by the server as just `p@ss`, truncated at the
ampersand, and the request fails as "invalid credentials" with nothing in any
log to explain it. `--data-urlencode 'password@-'` round-trips it exactly.

**The credentials are typed in rather than sourced from `auth.env`,** and that
is not a style preference. `auth.env` is a systemd `EnvironmentFile`, not a
shell script, and systemd does not require quoting.
Sourcing it with `.` hands
the file to the shell: measured with the very password above,
`. auth.env` printed `w%2Bord: command not found`, executed the embedded
`echo pwned`, and left the variable unset.
A `$` is expanded, a `;` or `$(…)` runs.
Typing the credentials also means the block still works once the two bootstrap
variables have been deleted as advised above, and from a laptop at the far end
of the tunnel where `auth.env` does not exist.

Both calls were run against this image: the master update answered 204 and read
back `bruteForceProtected: true`, and the user creation answered 201 and read
back.
If the web console does turn out to bounce, either use these calls or set the
master realm's Frontend URL to `http://localhost:8080` and document it.

The realm itself turns on brute-force protection, but `master` — where the
admin account lives — is not in `realm-spiritbound.json` and does not inherit
it.
Turn it on there by hand, once, through that tunnel.

### Why the realm has no localhost redirect

`spiritbound-client` accepts redirects only to
`https://spiritbound.timon-borter.ch/*`.
It is tempting to add `http://localhost:5173/*` so the dev server can log in,
and that would be a mistake: any program listening on that port on a player's
machine could then start its own flow and have Keycloak hand it a code for
their account.
PKCE does not help, because the attacker chose the challenge.

Nothing is lost by leaving it out.
Local development does not log in at all — it connects without a token and
SpacetimeDB mints an anonymous identity, which is the whole reason the module's
issuer allowlist has to be configuration rather than a literal when it arrives.
CI gets its own client when it needs one.

### The memory cap, and the reboot it took to get one

The unit passes `--memory 1200m`, and on a Raspberry Pi as shipped that does
nothing at all.
Raspberry Pi OS boots with `cgroup_disable=memory`, so the memory controller
does not exist; `docker run` discards the limit with a single warning, and
systemd's `MemoryMax=` is discarded silently.
Nothing on the host can be capped, this service included.

The flag is **not** in `/boot/firmware/cmdline.txt`, which is the first place
anyone looks.
The firmware supplies it as part of the device tree's default bootargs, and
every blob in `/boot/firmware` carries it:

```sh
fdtget /boot/firmware/<your-board>.dtb /chosen bootargs
```

It sits there among `coherent_pool` and `numa_policy`.
Editing the blob would work until the next firmware update overwrote it, so the
fix is an override appended to `cmdline.txt`, which the kernel parses after the
firmware's arguments:

```text
<existing arguments — do not remove any> cgroup_enable=memory cgroup_memory=1
```

That file must stay a single line with no wrapping, so append rather than edit,
and keep a copy first.
Both flags end up on `/proc/cmdline` together with the firmware's
`cgroup_disable=memory`; the later `cgroup_enable` is the one that wins.

Measured after the reboot, rather than assumed:

- `/sys/fs/cgroup/cgroup.controllers` gained `memory`, and the user slice now
  has it delegated, so `--memory` and `MemoryMax=` both work from here on.
- Keycloak came back on its own, because the unit is enabled and the user has
  lingering, and served the right issuer without being touched.
- It settles at about **560 MiB against the 1200 MiB cap**, which is where
  `-Xmx512m` was aimed.
  The JVM limit still does the real work; the cgroup is
  now a genuine backstop rather than a comment.
- The second start took 28s rather than 56s, the schema already being in place,
  and logged `Realm 'spiritbound' already exists. Import skipped` — the
  create-only behaviour described below, observed rather than predicted.

### Changing the realm afterwards

`deploy/keycloak/realm-spiritbound.json` is the realm as code, and it is baked
into the image rather than mounted, so a container started by hand cannot come
up realm-less and look healthy.

Baking it in has a cost, and it is worth stating plainly because it caught the
person who wrote this file within the hour: **editing the JSON does nothing
until you rebuild the image.**
A verification run against a freshly edited realm came back with brute-force
protection still off and the old redirect URIs still accepted, because the
container was running the previous build.
Rebuild, then restart:

```sh
docker build -t spiritbound-auth:local deploy/keycloak
systemctl --user restart spiritbound-auth
```

The rebuild is cheap — the realm is the last layer, so `kc.sh build` is cached
and it takes about a second.

But `--import-realm` only _creates_.
It will not update a realm that already exists in the database, so editing the
JSON and restarting changes nothing at all — a quiet failure mode worth
knowing about before it wastes an afternoon.
To apply a change, either edit the realm in the admin console and export it
back into the file, or drop the realm and let the import recreate it.

Be clear about what that second option costs, because "re-import the realm"
sounds administrative and is not.
Dropping the realm **deletes every user account in it**, along with their
credentials.
Recreating a player afterwards gives them a new `sub`, and since SpacetimeDB
computes `Identity` from `iss` and `sub`, that is a different person as far as
the game is concerned: their characters, their spirit and their account
progress are all still in the database, belonging to an identity nobody can log
in as again.
It is free before the first player exists and catastrophic afterwards.

So: once anyone has an account, change the realm through the admin console and
export it back into the file.
Never by dropping it.

The login theme is such a change for a realm that existed before the theme did.
Once the new image runs, open the realm `spiritbound` in the admin console, go to **Realm settings → Themes**, set **Login theme** to `spiritbound` and save.

**Export from the admin console, never with `kc.sh export`.**
A full export writes the realm's private signing keys into the file, and by
default its users along with their password hashes.
This file is tracked in git and baked into the image, so committing one hands
anybody who can read the repository the ability to sign a token with the real
`iss` and any player's `sub` — which is every player's account, permanently,
because the issuer and subject are exactly what `Identity` is computed from.
Rotating out of that means changing the realm keys and is not a thing you want
to discover you need.

The admin console's realm export masks secrets and excludes users unless you
ask for them, which is the export this file is written from.
If you ever do run `kc.sh export`, treat its output as a credential: read what
you need out of it and delete it.

If that becomes a regular annoyance, `keycloak-config-cli` reconciles a
declarative file against a running realm.
It was left out on purpose: its releases track Keycloak's with a lag, and
pinning two versions that have to agree costs more than it saves for one realm
with one public client.

## Reach it from the internet

The alpha is reachable through a port-forward on the home router and a dynamic DNS hostname.
Forward TCP 80 and 443 to the Pi.

**Not yet, though** — see the warning under [The login server](#the-login-server).
The module can check tokens, but ships with `auth.requireLogin` set to `false`, so forwarding these ports today exposes an unauthenticated database whatever Keycloak is doing in front of it.
Do this step once the published module has that setting `true` and the client can obtain a token.
Caddy needs 80 as well as 443, because it uses it to obtain and renew the certificate.
If the router's WAN address differs from what a "what is my IP" site reports, the ISP shares one address between customers and no port-forward can work.

A home IP changes, so something has to keep the hostname's A record pointing at it.
Many routers can do this themselves for the common providers; use that when yours can, because it needs nothing on the Pi.
Otherwise run `ddclient`, which Raspberry Pi OS packages (`sudo apt install ddclient`).
Its configuration is `/etc/ddclient.conf`, readable by root only because it holds the provider's credentials:

```text
daemon=300
protocol=<provider>
login=<provider-specific>
password=<provider-specific>
spiritbound.timon-borter.ch
```

There are two public hostnames now, not one.
The simplest arrangement is to make `auth.spiritbound.timon-borter.ch` a CNAME
to `spiritbound.timon-borter.ch`, so there is still only one address for
`ddclient` to keep current and the login server follows the game automatically.
If you prefer two A records instead, list both hostnames here, or the game page
will load after the home address changes while nobody can log in — and Caddy
cannot obtain the `auth.` certificate at all until that name resolves to this
Pi.

`daemon=300` refreshes every five minutes.
Everything in angle brackets is the provider's, so take it from their documentation.
Find the IP through a web lookup rather than the Pi's own interface, which holds the LAN address behind the router.
That directive differs between `ddclient` versions, so take it from `man ddclient` on the host.

Only 80 and 443 should ever be forwarded, never 3000 and never 8080.
The database stays on `127.0.0.1` through the `--listen-addr` flag above, and Keycloak through its `--publish 127.0.0.1:8080:8080`, so the reverse proxy is the only public surface.
Both hostnames resolve to the same address and the same two ports; Caddy tells them apart by name.
Anything else this Pi runs must stay unreachable from the internet the same way.

## Redeploy

> **Check `auth.requireLogin` before every release build.**
> The gate is a flag in the tracked `content/config.json`, and the bundle
> bakes in whatever that file said when it was built.
> A redeploy from a fresh or updated checkout therefore ships `false` again
> and silently reopens a server that was closed, with nothing in the build or
> the publish output to say so.
> Until that flag comes from somewhere a checkout cannot reset, reading it
> back is a manual step:
>
> ```sh
> node -e "console.log(require('./content/config.json').auth)"
> ```

> **The client's issuer is a build-time value too, and is lost the same way.**
> `VITE_AUTH_ISSUER` lives only in the environment of the build, never in the
> tracked tree, so a redeploy that omits it ships a client that connects with
> no token at all.
> Against a module with the gate on that refuses every player, and the build
> has no login server configured, so it cannot even offer them a sign-in — it
> logs to the console and shows an empty world.
> Pass it on every release build, not only the first.

```sh
VITE_DB_URI=wss://play.example.com \
  VITE_AUTH_ISSUER=https://auth.example.com/realms/spiritbound \
  pnpm run build:release
rsync -a --delete --exclude bin/ dist/ pi@raspberrypi.local:/srv/spiritbound/app/
# on the host:
/srv/spiritbound/bin/spacetimedb-cli publish \
  --server http://127.0.0.1:3000 -j /srv/spiritbound/app/module/bundle.js spiritbound
```

On Windows, replace the `rsync` line with the client and module upload from _Without rsync (Windows)_ above.

The server itself does not need restarting for a module update.
Players do need to reload the page, because their bundle is the old one.

Turning `auth.requireLogin` on is the exception.
A republish hot-swaps the module without dropping open sockets, and the gate runs only when a connection is made, so every client that connected while it was off keeps its subscriptions and can keep calling reducers until it disconnects.
Restart `spiritbound-db` after that particular publish, or the change protects only the next player to arrive.

Your own CLI identity keeps working.
It is server-issued and so can never be on the allowlist, which is why the gate exempts whoever published the database: a REST call runs the connection check before `_requireOwner` sees the sender, and without that exemption enabling login would cost you `seed_cards`, `seed_items`, `seed_zones`, `spawn_enemy` and `grant_xp`.
Reseed with that same publishing identity, not with a token from the realm — a realm token passes the gate and is then refused by the owner check, which is a confusing way to learn this.

> **Enabling the gate strands every anonymous character.**
> `Identity` is computed from the exact `iss` and `sub` in a token, so the
> same person arriving with a Keycloak token instead of a host-minted one is
> a different player with an empty account, while their old characters,
> spirit and progress belong to an identity that can no longer connect.
> There is no migration: turn the gate on before the first real playtest, or
> accept that the playtest's characters end there.

## Breaking changes and wipes

A schema change that cannot be applied to existing rows makes `publish` refuse
until you pass `--delete-data=always` (the `=` is required; the flag takes an
optional value, so the spaced form eats the database name instead), which destroys every character in the
database.

Adding a timer is **not** such a change, although it reads like one.
`db.init` really does run once per database, so a schedule seeded only there
would never start on a database that already exists — regen shipped that way
and sat dead until its row was inserted by hand.
That is why `_ensureRepeatingSchedules` runs from `clientConnected` instead,
inserting each repeating schedule's row whenever its table is empty.
A schedule added to the module later therefore starts by itself, as long as it
is registered there and not only in `init`.

Measured against v2.19.0 rather than assumed.
A database holding seeded rows took a republish that added a new scheduled
table, with no `--delete-data`, and reported `Updated database`.
Every existing row survived, and the new schedule's row was in place
afterwards.

So the spawn director ([#97](https://github.com/bbortt/spiritbound/issues/97))
and anything else scheduled can land after the first playtest without costing
anyone their character.
What forces a wipe is a schema change that cannot be applied to rows that
already exist — altering or dropping a populated column — not new tables and
not new schedules.
