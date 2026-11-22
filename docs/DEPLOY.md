<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Deploying Tideline

Tideline runs as one Docker container with one data volume. Put a reverse proxy with HTTPS in front of it.

## 1. Configure

```bash
cp .env.example .env
```

Set at least `ORIGIN` to the exact address people will use, for example `https://journal.example.com`. Passkeys (coming in Phase 3) are tied to this address, so choose it once.

## 2. Start

```bash
docker compose up -d
docker compose logs tideline | grep "setup code"
```

Open `ORIGIN/setup`, enter the setup code and create the admin account. The code stops working once the first account exists.

The container listens on `127.0.0.1:3000` by default, so only the reverse proxy on the same machine can reach it.

## 3. HTTPS

### A public address

Any reverse proxy works. With [Caddy](https://caddyserver.com), the whole configuration is:

```
journal.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

Set `TRUST_PROXY=1` in `.env` so rate limits see visitors' real addresses.

### Home network or VPN only

If the address should only work at home or over a VPN (WireGuard, Tailscale), the server can't be reached for the usual Let's Encrypt check. Use the **DNS challenge** instead: your proxy proves it owns the domain by adding a DNS record through your DNS provider's API.

1. Point `journal.example.com` at the server's **private** address (for example `192.168.1.20`, or its Tailscale address) in your DNS, or in your home router's local DNS.
2. Use a Caddy build with your DNS provider's plugin (for example `caddy-dns/cloudflare`), and give it an API token:

```
journal.example.com {
	tls {
		dns cloudflare {env.CF_API_TOKEN}
	}
	reverse_proxy 127.0.0.1:3000
}
```

3. Don't forward any ports from the internet. Phones and laptops connect through the VPN.

Reminder links (coming in Phase 4) then only open when someone is at home or on the VPN.

### Behind an existing Traefik

If Traefik already runs on the server, skip Caddy and use `docker-compose.traefik.yml`. It removes the host port and adds Traefik labels. In `.env`:

```
ORIGIN=https://journal.example.com
TRUST_PROXY=1
COMPOSE_FILE=docker-compose.yml:docker-compose.traefik.yml
TIDELINE_HOST=journal.example.com
TRAEFIK_NETWORK=proxy            # the network Traefik reaches containers on
TRAEFIK_CERTRESOLVER=letsencrypt # your resolver; a DNS-challenge resolver works for private installs
```

Then `docker compose up -d --build`.

Anything specific to your install goes in `compose.local.yml` (ignored by git), added to the end of `COMPOSE_FILE`. For example, an IP allowlist and a second name that forwards to the main one:

```yaml
services:
  tideline:
    labels:
      traefik.http.routers.tideline.middlewares: internal-allowlist@file
      traefik.http.routers.tideline-alias.rule: Host(`diary.example.com`)
      traefik.http.routers.tideline-alias.entrypoints: websecure
      traefik.http.routers.tideline-alias.tls.certresolver: letsencrypt
      traefik.http.routers.tideline-alias.middlewares: internal-allowlist@file,tideline-alias
      traefik.http.routers.tideline-alias.service: tideline
      traefik.http.middlewares.tideline-alias.redirectregex.regex: ^https?://diary\.example\.com/(.*)
      traefik.http.middlewares.tideline-alias.redirectregex.replacement: https://journal.example.com/$${1}
      traefik.http.middlewares.tideline-alias.redirectregex.permanent: "true"
```

## 4. Reminders (optional)

People can choose check-in reminders in Settings, by email, iMessage or both. Turn on whichever you can offer, then restart Tideline. The log says `Reminders on: …` when it worked.

**Email** needs an SMTP account. Any provider that supports SMTP works (Fastmail, Gmail with an app password, your ISP, or a relay on your network):

```bash
SMTP_URL=smtps://user%40example.com:app-password@smtp.example.com:465
MAIL_FROM=Tideline <tideline@example.com>
```

Use `smtps://…:465` for TLS from the start, or `smtp://…:587` for STARTTLS. Write any `@` or `:` inside the user name or password as `%40` and `%3A`.

**iMessage** goes through a [BlueBubbles](https://bluebubbles.app) server running on a Mac signed into iMessage. Use the server's address as Tideline's container sees it, and its password:

```bash
BLUEBUBBLES_URL=http://192.168.1.20:1234
BLUEBUBBLES_PASSWORD=your-bluebubbles-password
# BLUEBUBBLES_METHOD=private-api   # only if you've turned on the Private API
```

BlueBubbles sends its password in the address of each request, so keep it on your home network or behind HTTPS. Reminders come from the Apple ID signed in on that Mac.

What a reminder says: the name the person gave it and a link to Tideline, nothing more. Everyone picks their own times, days and addresses. Times follow the time zone of the device they last saved from. If the server was down at a reminder's time, it still goes out up to 15 minutes late, then waits for the next day.

## 5. Backups

Everything lives in the `tideline-data` volume, in `tideline.db`. The journal content in it is encrypted, so backups are safe to store anywhere. To copy it safely while running:

```bash
docker compose exec tideline node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/tideline.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker compose cp tideline:/data/backup.db ./tideline-backup-$(date +%F).db
```

A backup can't bring back a journal whose owner has lost both their password and recovery code.

## 6. Updating

```bash
git pull
docker compose build --pull
docker compose up -d
```

The database upgrades itself on start. Take a backup first.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `ORIGIN` | (required) | The public address, e.g. `https://journal.example.com` |
| `PORT` | `3000` | Port inside the container |
| `DATA_DIR` | `/data` | Where the database is stored |
| `SETUP_CODE` | random, printed in the log | Fixed code for creating the first admin |
| `SESSION_IDLE_DAYS` | `14` | Days a sign-in lasts without being used |
| `INVITE_HOURS` | `48` | Hours an invite link stays valid |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy that sets `X-Forwarded-For`. Only the last address (the one the proxy added) is used |
| `SOURCE_URL` | empty | Link to your copy of the source code, shown in Settings (AGPL-3.0) |
| `SMTP_URL` | empty | SMTP server for email reminders, e.g. `smtps://user:pass@smtp.example.com:465` |
| `MAIL_FROM` | empty | From address on reminder emails |
| `BLUEBUBBLES_URL` | empty | BlueBubbles server for iMessage reminders |
| `BLUEBUBBLES_PASSWORD` | empty | That server's password |
| `BLUEBUBBLES_METHOD` | `apple-script` | `private-api` if the BlueBubbles Private API is on |
| `REMINDERS` | on | Set to `0` to stop this copy sending reminders |
