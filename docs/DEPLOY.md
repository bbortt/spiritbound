# Deploying spiritbound

SpacetimeDB runs natively on a 64-bit Raspberry Pi — the release ships
`spacetime-aarch64-unknown-linux-gnu.tar.gz`, so no Docker is needed on the
host.
Docker stays a local development convenience only.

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
`spacetimedb` SDK version in `client/package.json`.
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
than `spiritbound`, `SKIP_CLI=1` to skip the 70 MB binary download, and `OUT` to
write somewhere other than `dist/`.

On the host, keep the release separate from the things it must never take with
it:

```text
/srv/spiritbound/app/      <- rsync target, disposable, replaced every deploy
/srv/spiritbound/data/     <- the database
/srv/spiritbound/secrets/  <- the identity keys
```

```sh
rsync -a --delete dist/ pi@raspberrypi.local:/srv/spiritbound/app/
```

`--delete` is safe against `app/` and would be ruinous one directory up, which
is the whole reason for the split.

## Generate the identity keys, once

`spacetimedb-standalone` refuses to start without an ES256 keypair — it exits
with `cannot omit --jwt-{pub,priv}-key-path when those options are not specified
in config.toml`.
It signs every player identity token with that key, so generate it once, outside
the directory you rsync into, and back it up:

```sh
mkdir -p /srv/spiritbound/secrets && cd /srv/spiritbound/secrets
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
/srv/spiritbound/app/bin/spacetimedb-standalone start \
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

Run it as a systemd unit so it comes back after a reboot, with
`Restart=on-failure` and the command above as `ExecStart`.

## Publish the module

```sh
cd /srv/spiritbound/app
./bin/spacetimedb-cli publish \
  --server http://127.0.0.1:3000 \
  -j module/bundle.js \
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
Without them the CLI creates an identity on first use and keeps it in
`~/.config/spacetime/cli.toml`; that file is what authorizes every later update,
so it belongs in the same backup as the JWT keys.

## Serve the client

The client is static files, so any web server will do.
Serving it from the same origin as the database avoids both mixed content and
CORS, because the SDK only ever calls `/v1/database/<name>/subscribe`.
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
the internet; behind a Cloudflare tunnel the certificate is the edge's and
Caddy can serve plain HTTP locally.
Which of those to use is [#91](https://github.com/bbortt/spiritbound/issues/91).

## Redeploy

```sh
VITE_DB_URI=wss://play.example.com pnpm run build:release
rsync -a --delete dist/ pi@raspberrypi.local:/srv/spiritbound/app/
# on the host, from /srv/spiritbound/app:
./bin/spacetimedb-cli publish \
  --server http://127.0.0.1:3000 -j module/bundle.js spiritbound
```

The server itself does not need restarting for a module update.
Players do need to reload the page, because their bundle is the old one.

## Breaking changes and wipes

A schema change that cannot be applied to existing rows makes `publish` refuse
until you pass `--delete-data always`, which destroys every character in the
database.

Scheduled work is the trap worth knowing in advance: `db.init` runs **once per
database**, so a schedule added after the database exists never starts.
Making it start means republishing with a wipe.
If the alpha's characters are meant to survive, land anything scheduled —
notably the spawn director,
[#97](https://github.com/bbortt/spiritbound/issues/97) — before the first
playtest rather than after it.
