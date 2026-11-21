<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Tideline threat model

This document says what Tideline's encryption protects against, how, and where its limits are. If you find a gap, please report it privately (see [SECURITY.md](../SECURITY.md)).

## What we protect

| Asset | Where it exists unencrypted |
|---|---|
| Journal text, feelings, body notes | Only in the writer's open, unlocked browser tab |
| Password | Only while typed, in the writer's browser |
| Recovery code | Only while shown or typed, in the writer's browser (and on the paper they keep) |
| Journal key | Only in the writer's unlocked browser tab |

## Keys

```
password ── Argon2id(salt, 64 MiB, 3 passes) ──> master key
master key ── HKDF-SHA256("tideline-auth-v1") ──> auth key ──> server stores scrypt(auth key)
master key ── HKDF-SHA256("tideline-wrap-v1") ──> wrap key   (never leaves the device)

recovery code (160 random bits) ── HKDF("tideline-recovery-auth-v1") ──> recovery auth key ──> server stores scrypt(...)
                                └─ HKDF("tideline-recovery-wrap-v1") ──> recovery wrap key  (never leaves the device)

journal key (random AES-256)
  stored on the server as AES-256-GCM(wrap key, journal key)
  and as AES-256-GCM(recovery wrap key, journal key)

each day page = AES-256-GCM(journal key, JSON, AAD = "tideline:day:v1:<user id>:<date>")
```

- All encryption uses the browser's built-in WebCrypto. Argon2id comes from the audited `hash-wasm` WebAssembly module. Tideline has no cryptography of its own.
- Every encryption uses a fresh random 96-bit nonce.
- The additional data (AAD) ties each page to one person and one date, so the server can't swap pages between people or days without decryption failing.
- The server hashes auth keys again with scrypt, so a stolen database can't be replayed as a sign-in and still costs Argon2id + scrypt per password guess.
- For unknown usernames, the server returns a stable fake salt and spends the same time checking, so sign-in doesn't reveal who has an account.

## What the server knows

- Usernames, display names, roles, when accounts were created.
- Which **dates** have a page, when each was last saved, and roughly how large it is.
- Per-person settings: hour range, clock format, lock time.
- Sign-in sessions: times and browser user-agent.

It never knows which **hours** have entries, what was written, which feelings were chosen, or any password, recovery code or key.

## Threats and how they're handled

| Threat | Result |
|---|---|
| Someone copies the database or a backup | They get ciphertext. To read a journal they must guess that person's password, paying Argon2id (64 MiB) + scrypt per guess. A long passphrase makes this impractical. |
| The admin wants to read a family member's journal | Not possible. The admin never holds anyone's journal key. |
| Someone guesses passwords against the sign-in page | Rate limited per address and per username. |
| A stolen session cookie | Lets the thief see dates and settings, not content. Unlocking still needs the password. The cookie is `HttpOnly`, `SameSite=Strict`, and `Secure` over HTTPS. |
| Cross-site requests | API writes must come from the same origin. Strict Content-Security-Policy, no third-party scripts, fonts or images. |
| A lost or forgotten password | The recovery code unlocks the journal and sets a new password. The used code is retired and replaced. |
| A lost password **and** recovery code | The journal can't be decrypted by anyone. An admin reset (Phase 3) restores the account, not old pages. This is deliberate. |

## Known limits

- **The server delivers the app code.** Like every web app with end-to-end encryption, a server that's been taken over could send a modified app that leaks keys. Self-hosting, HTTPS, a strict CSP, and building from tagged public releases reduce this risk. They don't remove it.
- **An unlocked device is open.** Anyone using your unlocked tab can read your journal. Auto-lock limits the window.
- **Dates are visible.** The server can see that someone wrote on a given day.
- **Browser extensions** with access to the page can read what's on screen.
- **No forward secrecy for stored pages.** If a journal key and the database both leak, all pages can be read. Changing your password re-wraps the same journal key; it doesn't re-encrypt old pages.

## Checks in the test suite

- `tests/no-plaintext.test.ts` captures every request body the client produces and asserts that the password, recovery code and journal text never appear.
- `tests/crypto.test.ts` checks wrong passwords fail, pages can't be moved between people or dates, and nonces are fresh.
- `tests/server.test.ts` checks setup, sign-in, invites, version conflicts, recovery and account disabling.
