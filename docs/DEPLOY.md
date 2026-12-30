# Deploying spiritbound

SpacetimeDB runs natively on a 64-bit Raspberry Pi — the release ships
`spacetime-aarch64-unknown-linux-gnu.tar.gz`, so no Docker is needed on the
host.
Docker stays a local development convenience only.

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
Keep the matcher at `/v1/*`: narrowing it to the socket path alone logs
everyone out who already has a token.
With Caddy:

```caddy
play.example.com {
	handle /v1/* {
		reverse_proxy 127.0.0.1:3000
	}
	handle {
		root * /srv/spiritbound/app/client
		file_server
	}
}
```

Then the build URI is simply `wss://play.example.com` — same host, same port,
no second certificate.

A page served over `https` cannot open a `ws://` socket; browsers block it as
mixed content.
So the client and the database both need TLS, which is the main reason to put
them behind one origin.
Caddy obtains a certificate automatically when ports 80 and 443 reach it from
the internet, and a port-forward on the home router provides exactly that
([#91](https://github.com/bbortt/spiritbound/issues/91)).

## Reach it from the internet

The alpha is reachable through a port-forward on the home router and a dynamic DNS hostname.
Forward TCP 80 and 443 to the Pi.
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
play.example.com
```

`daemon=300` refreshes every five minutes.
Everything in angle brackets is the provider's, so take it from their documentation.
Find the IP through a web lookup rather than the Pi's own interface, which holds the LAN address behind the router.
That directive differs between `ddclient` versions, so take it from `man ddclient` on the host.

Only 80 and 443 should ever be forwarded, never 3000.
The database stays on `127.0.0.1` through the `--listen-addr` flag above, so the reverse proxy is the only public surface.
Anything else this Pi runs must stay unreachable from the internet the same way.

## Redeploy

```sh
VITE_DB_URI=wss://play.example.com pnpm run build:release
rsync -a --delete --exclude bin/ dist/ pi@raspberrypi.local:/srv/spiritbound/app/
# on the host:
/srv/spiritbound/bin/spacetimedb-cli publish \
  --server http://127.0.0.1:3000 -j /srv/spiritbound/app/module/bundle.js spiritbound
```

On Windows, replace the `rsync` line with the client and module upload from _Without rsync (Windows)_ above.

The server itself does not need restarting for a module update.
Players do need to reload the page, because their bundle is the old one.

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
