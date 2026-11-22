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

passkey (WebAuthn, user verification required)
  PRF(salt = SHA-256("tideline-prf-salt-v1")) ── HKDF("tideline-passkey-wrap-v1") ──> passkey wrap key (never leaves the device)
  stored on the server: the passkey's public key, and AES-256-GCM(passkey wrap key, journal key)
```

### Passkeys

- A passkey signs in with a signature the server checks against the stored public key (SimpleWebAuthn). User verification (fingerprint, face or device PIN) is required, so a passkey counts as two factors.
- Where the browser and authenticator support the WebAuthn **PRF** extension, the passkey also produces a secret that never leaves the device. Tideline wraps the journal key with it, so the passkey can **unlock** the journal without a password.
- The browser code that talks to the passkey is Tideline's own (`src/lib/client/webauthn.ts`), so the PRF output is never put into a request. `tests/webauthn-client.test.ts` checks this.
- Without PRF support, a passkey only signs in; unlocking then needs the password.
- Adding a passkey needs the password, so a stolen session cookie can't add one.

### Authenticator codes

- TOTP (RFC 6238, SHA-1, 6 digits, 30 s), checked on password sign-in when turned on. Each code works once.
- The TOTP secret has to be readable by the server to check codes, so it's stored in the database as is. A stolen database therefore removes this second factor, but still doesn't reveal any journal content.

### Admin password reset and key generations

- The admin can create a one-time reset link (24 hours). Following it creates a **new** journal key, password and recovery code. The key generation number goes up by one.
- Pages saved before the reset stay encrypted with the old key, and the admin never sees that key. The old key's recovery-code copy is kept. If the person later finds their old recovery code, Tideline unlocks the old key and stores it wrapped by the current key, so old pages open again.
- A reset removes passkeys, the authenticator app and every sign-in, since they belonged to the old key.
- An admin who's also a bad actor could reset someone's password to sign in as them. They would get an empty journal. Older pages stay unreadable. The person notices, because their password stops working.

- All encryption uses the browser's built-in WebCrypto. Argon2id comes from the audited `hash-wasm` WebAssembly module. Tideline has no cryptography of its own.
- Every encryption uses a fresh random 96-bit nonce.
- The additional data (AAD) ties each page to one person and one date, so the server can't swap pages between people or days without decryption failing.
- The server hashes auth keys again with scrypt, so a stolen database can't be replayed as a sign-in and still costs Argon2id + scrypt per password guess.
- For unknown usernames, the server returns a stable fake salt and spends the same time checking, so sign-in doesn't reveal who has an account.

## What the server knows

- Usernames, display names, roles, when accounts were created.
- Which **dates** have a page, when each was last saved, and roughly how large it is.
- Per-person settings: hour range, clock format, lock time.
- If someone turns on reminders: their reminder names and times, days, time zone, and the email address or phone number they go to.
- Sign-in sessions: times and browser user-agent.

It never knows which **hours** or minutes have entries, how many there are, what was written, which feelings were chosen, or any password, recovery code or key.

## Threats and how they're handled

| Threat | Result |
|---|---|
| Someone copies the database or a backup | They get ciphertext. To read a journal they must guess that person's password, paying Argon2id (64 MiB) + scrypt per guess. A long passphrase makes this impractical. |
| The admin wants to read a family member's journal | Not possible. The admin never holds anyone's journal key. |
| Someone guesses passwords against the sign-in page | Rate limited per address and per username. |
| A stolen session cookie | Lets the thief see dates and settings, not content. Unlocking still needs the password. The cookie is `HttpOnly`, `SameSite=Strict`, and `Secure` over HTTPS. |
| Cross-site requests | API writes must come from the same origin. Strict Content-Security-Policy, no third-party scripts, fonts or images. |
| A lost or forgotten password | The recovery code unlocks the journal and sets a new password. The used code is retired and replaced. |
| A lost password **and** recovery code | The journal can't be decrypted by anyone. An admin reset restores the account with a new key, not old pages. This is deliberate. |
| A stolen password | Sign-in also needs an authenticator code, if one is set up. A passkey sign-in needs the device and its fingerprint, face or PIN. |

## Known limits

- **The server delivers the app code.** Like every web app with end-to-end encryption, a server that's been taken over could send a modified app that leaks keys. Self-hosting, HTTPS, a strict CSP, and building from tagged public releases reduce this risk. They don't remove it.
- **An unlocked device is open.** Anyone using your unlocked tab can read your journal. Auto-lock limits the window.
- **Dates are visible.** The server can see that someone wrote on a given day.
- **Browser extensions** with access to the page can read what's on screen.
- **Reminders leave the house.** A reminder goes through your email provider, or Apple through BlueBubbles. They see that a message titled with your reminder's name was sent at that time. Reminder messages never include anything from the journal. Name reminders with that in mind.
- **No forward secrecy for stored pages.** If a journal key and the database both leak, all pages can be read. Changing your password re-wraps the same journal key; it doesn't re-encrypt old pages.

## Checks in the test suite

- `tests/no-plaintext.test.ts` captures every request body the client produces and asserts that the password, recovery code and journal text never appear.
- `tests/crypto.test.ts` checks wrong passwords fail, pages can't be moved between people or dates, and nonces are fresh.
- `tests/server.test.ts` checks setup, sign-in, invites, version conflicts, recovery, account disabling, authenticator codes, and admin resets with locked and later unlocked older pages.
- `tests/totp.test.ts` checks codes against the RFC 6238 test vectors and refuses reused codes.
- `tests/webauthn-client.test.ts` checks the passkey PRF output never goes into a request.
- `tests/reminders.test.ts` checks reminders go out once, at the right local time and days, and are skipped after a recent save.
