# Developing Spiritbound

How to run the game on your own machine and change it.
To put it on a server, see [docs/DEPLOY.md](docs/DEPLOY.md).

## What you need

- Node.js 24
- pnpm, in the version pinned in `package.json` (`corepack enable` sets it up)
- Docker, for the local database and for generating the client bindings
- Git LFS, because larger art is stored there

## Run the game

```sh
git clone git@github.com:bbortt/spiritbound.git
cd spiritbound
git lfs install && git lfs pull
corepack enable
pnpm install

pnpm spacetime:publish:local   # starts a database and publishes the server module
pnpm ui:start                  # starts the client; open the address it prints
```

A new database fills itself with cards, items, the first zone and its enemies.

`spacetime:publish:local` always starts with an **empty** database.
It removes the previous local one, including every character in it.

### Logging in locally

You do not.
`auth.requireLogin` is `false` in `content/config.json`, so the module accepts the anonymous identity SpacetimeDB mints for a client that arrives without a token.
That is how both `pnpm ui:start` and the integration suite connect.

Turning it on refuses every one of them, `pnpm vitest:integration` included.
The suite acts through identities minted by `POST /v1/identity`, whose issuer is the host itself rather than a login server, and a REST reducer call runs the connection hook exactly as a WebSocket does.
Enabling the gate belongs to a deployment that has a login server.

The client side of it is off by the same default, and for a reason of its own: `VITE_AUTH_ISSUER` is unset, so `bootAuth` returns the anonymous token store before it constructs anything, and no login server has to exist for the game to start.
Setting that variable is what turns the flow on, and it then refuses to connect without a token rather than falling back — a half-configured build should not look like a working one.

To exercise the login flow locally you need a login server of your own, and the realm's client must list `http://localhost:5173/` in its `redirectUris` and `http://localhost:5173` in its `webOrigins`; the deployed realm lists only the public site, so a development build cannot borrow it.
The trailing slash on the redirect is not a typo: the client returns the player to the page's origin with one, Keycloak compares a non-wildcard redirect exactly, and the mismatch shows up as `Invalid parameter: redirect_uri` before the login form ever renders.
The decision itself does not need any of that: `client/src/auth/bootDecision.ts` is pure, and its tests cover every branch, including the one where a `?code=` on a development page is ignored rather than exchanged.

## Previewing Card Effects and the View

With the client running (`pnpm ui:start`), open `/preview.html` on the address it prints.
It plays the effect of every active card, without a database or a character.
The slider changes how strongly the view is tilted, and the page marks the enemies a cast hits.
A release build does not contain the page.

## Previewing the Docs Site

The documentation site lives in `site/` and is built with [Jekyll](https://jekyllrb.com) using the [just-the-docs](https://just-the-docs.com) theme.

**Prerequisites:** Ruby (with Devkit) and Bundler - on Windows use [RubyInstaller](https://rubyinstaller.org) (`Ruby+Devkit` variant), then run `gem install bundler`.

```shell
cd site
bundle install
bundle exec jekyll serve --livereload
```

The site is served at <http://localhost:4000> and reloads automatically on file changes.

## Where things are

| Path               | What it holds                                                                     |
| ------------------ | --------------------------------------------------------------------------------- |
| `client/`          | The browser client (Phaser and Vite)                                              |
| `spacetimedb/src/` | The server module; the game rules are plain functions in `rules/`                 |
| `content/`         | Cards, equipment, zones and tuning values as JSON, checked when the server starts |
| `tools/`           | Generators, such as the map builder                                               |
| `site/`            | The player guide (Jekyll)                                                         |
| `docs/`            | Design, lore, balance and architecture                                            |
| `docs/spec/`       | Stories and specs: what the system must do                                        |

## Change something

New features and behavior changes start with a story and its specs, and the code is anchored to them with [clew](.clewrc.json).
[CLAUDE.md](CLAUDE.md) describes the steps, for people as well as for coding agents.

Before you design a feature, read [Skill first, grind second](docs/GAME_DESIGN.md#skill-first-grind-second).

After changing a table or a reducer, run `pnpm spacetime:generate` and commit the result.

## Check your work

```sh
pnpm vitest                # unit tests, no database needed
pnpm vitest:integration    # integration tests, need a freshly published database
pnpm -C client build       # type-checks and builds the client
pnpm prettier:check
pnpm lint:markdown
pnpm exec clew check
```

Run the integration suite against a freshly published database.
The suite is not idempotent across runs against the same database: every run
leaves live enemies behind, a full run ends with tens of them alive in zone 1,
and on a second run those strays attack the new test characters and fail
assertions in other test files.
A failure in a test file you did not touch is the first symptom of that
accumulation, not a regression in the change you are making.

## Documents

- [GAME_DESIGN.md](docs/GAME_DESIGN.md): the design and its pillars
- [LORE.md](docs/LORE.md): the world, its tone and its names
- [BALANCE.md](docs/BALANCE.md): the numbers
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): structural decisions and their reasons
- [AGENTS.md](AGENTS.md): SpacetimeDB reference for coding agents
