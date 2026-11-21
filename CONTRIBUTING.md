<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Contributing to Tideline

Thanks for helping. Tideline holds people's most private writing, so changes are reviewed carefully, especially anything touching keys, encryption or what the server stores.

## Ground rules

- **No home-made cryptography.** Use WebCrypto and the existing helpers in `src/lib/crypto/`. Changes there need a clear explanation and tests.
- **The server never sees plaintext.** If a feature needs data on the server, it must be encrypted on the device first, or be clearly non-sensitive (and listed in `docs/THREAT_MODEL.md`).
- **No third-party requests.** No CDNs, web fonts, analytics or trackers. Everything ships with the app.
- **Feelings content must be original.** Don't copy words, groupings or text from other wheels, worksheets or books. See [data/WORDLIST.md](data/WORDLIST.md).
- **Dependencies must be compatible with AGPL-3.0.** `npm run licenses` checks this. Prefer no new dependency at all.

## Sign your commits (DCO)

We use the [Developer Certificate of Origin](https://developercertificate.org/) instead of a contributor agreement. Add a sign-off to each commit to confirm you have the right to submit it:

```bash
git commit -s -m "Describe your change"
```

This adds `Signed-off-by: Your Name <you@example.com>` to the message.

## License headers

Every source file starts with an SPDX header:

```ts
// SPDX-License-Identifier: AGPL-3.0-or-later
```

Use `<!-- ... -->` in Svelte, HTML and Markdown files. Data files that can't hold comments get a `<file>.license` file next to them. `node scripts/check-spdx.mjs` checks this.

## Before opening a pull request

```bash
npm test
npm run check
npm run build
node scripts/check-spdx.mjs
npm run licenses
```

## Writing style for the app

Plain, kind and specific. Name things the way people do ("Lock", "recovery code"), not the way the system does. Error messages say what went wrong and how to fix it, without apologising.
