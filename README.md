<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Tideline

A private, self-hosted feelings journal for families. Every day opens as a new page broken into hours, and you can check in at any minute, as often as you like. Each check-in has the fields of a mindful emotions journal: what happened, pleasant/neutral/unpleasant, feelings from a wheel, intensity and body sensations.

**Only the person who writes an entry can read it.** Entries are encrypted in the browser before they're saved. The server, and whoever runs it, stores only scrambled bytes. The family admin can invite and manage accounts but can never read a journal.

> **Status: 0.4, early development.** Done so far: encryption, accounts, the hourly day page with as many check-ins per hour as you like, the feelings wheel, week view, trends, passkeys, authenticator codes, admin resets, and email and iMessage reminders. Stat sharing and encrypted backups are next. See [the roadmap](#roadmap). Don't rely on it for anything you can't afford to lose yet.

## How the privacy works

- Your password is stretched on your device with **Argon2id**. Half of the result proves who you are to the server. The other half unlocks your **journal key** and never leaves the device.
- Your journal key is a random AES-256 key made on your device. The server only keeps it **wrapped** (encrypted) by your password and, separately, by your **recovery code**.
- Each day's page is encrypted with **AES-256-GCM**, bound to your account and that date.
- The key lives only in the open tab's memory and is forgotten when Tideline **locks** (after a few minutes away, or with the Lock button).

Details, including what this does *not* protect against: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Run it

You need Docker and a domain name pointing at your server. Passkeys require HTTPS and a fixed address.

```bash
git clone <this repository> tideline && cd tideline
cp .env.example .env    # set ORIGIN to your address, e.g. https://journal.example.com
docker compose up -d
docker compose logs tideline | grep "setup code"
```

Open your address, go to `/setup` and enter the setup code from the log to create the admin account. Then invite the rest of the family from the Admin page.

Full guide, including HTTPS for a home-network-only install and backups: [docs/DEPLOY.md](docs/DEPLOY.md).

## Develop

```bash
npm install
npm run dev      # http://localhost:5173, data in ./data-dev
npm test         # unit and server tests
npm run check    # type check
```

Node 22.13 or newer is required (Tideline uses Node's built-in SQLite).

## Roadmap

| Phase | What | Status |
|---|---|---|
| 1 | Accounts, invites, encryption, recovery codes, hourly day page, settings | Done |
| 2 | Feelings wheel, pleasant/neutral/unpleasant, intensity, body sensations, week view, Emotions journal, my trends | Done |
| 3 | Passkeys that unlock the journal, authenticator codes, admin password reset | Done |
| 4a | Several timed check-ins per hour, email and iMessage (BlueBubbles) reminders | Done |
| 4b | Opt-in stat sharing with chosen people, encrypted backups | Next |
| After 1.0 | More reminder connectors: Telegram, phone notifications, Signal, Discord, WhatsApp, Apprise | |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security problems: please follow [SECURITY.md](SECURITY.md) and don't open a public issue.

## License

Tideline is free software, licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). If you run a modified version for other people, you must offer them its source code. Set `SOURCE_URL` so Settings links to it.

The default feelings word list in [`data/wheel.json`](data/wheel.json) is public domain ([CC0 1.0](LICENSES/CC0-1.0.txt)). See [data/WORDLIST.md](data/WORDLIST.md) for where it came from.

The check-in prompts credit the people who developed the techniques (for example RAIN, by Michele McDonald and Tara Brach). No third-party worksheet or handout material is included.
