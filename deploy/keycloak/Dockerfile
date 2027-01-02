# Keycloak for spiritbound — the login server `CLAUDE.md` names in the tech
# stack. See `docs/DEPLOY.md` and
# https://github.com/bbortt/spiritbound/issues/214.
#
# Two stages on purpose. `kc.sh build` bakes the database vendor into the
# image, so the server can start `--optimized` and skip the re-augmentation it
# would otherwise do on every boot. On aarch64 that augmentation is slow
# enough to notice on a Raspberry Pi, and this is a Pi.
#
# The base is pinned by digest, not by tag. Quay republishes `26.8.4` as
# rebuilds land beside it (`26.8.4-0`, `-1`, `-2` …), so the tag alone still
# moves under you.
#
# Spelled out on both `FROM` lines rather than hoisted into an `ARG`, even
# though that repeats 80 characters of digest. Dependabot's docker ecosystem
# reads `FROM` lines, and a reference it cannot see is a reference it never
# offers to update — which on an internet-facing login server means sitting on
# a known CVE until somebody notices by chance.
# The duplication is safe because it is checked:
# `scripts/ensure-keycloak-image-pin.mjs` fails the lint job if either
# reference loses its digest or the two stages drift apart, which would have
# `kc.sh build` augment one version while `--optimized` starts another.
FROM quay.io/keycloak/keycloak:26.8.4@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165 AS builder

# Postgres lives on another machine on the LAN; this only fixes the vendor so
# the JDBC driver and the schema are built in. The connection itself is
# configured at run time, by the unit, because it holds a password.
ENV KC_DB=postgres

RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.4@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165

COPY --from=builder /opt/keycloak/ /opt/keycloak/

COPY themes/spiritbound /opt/keycloak/themes/spiritbound

# Baked in rather than bind-mounted: the realm is part of the artifact, and a
# container started by hand without the mount would otherwise come up with no
# realm at all and look fine. Note that `--import-realm` only *creates* — it
# will not update a realm that already exists in the database. Changing the
# realm after the first start is a deliberate act, described in
# `docs/DEPLOY.md`.
COPY realm-spiritbound.json /opt/keycloak/data/import/realm-spiritbound.json

ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized", "--import-realm"]
