<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Security policy

Tideline exists to keep journals private, so security reports are the most useful contribution you can make.

## Reporting a problem

**Please don't open a public issue for security problems.** Use GitHub's private vulnerability reporting on this repository (the "Report a vulnerability" button under the Security tab).

Include what you found, how to reproduce it, and what an attacker could do with it. We aim to reply within 7 days and to fix confirmed problems as quickly as their severity calls for. We'll credit you in the release notes unless you'd rather not be named.

## Scope

In scope: anything that could let someone other than the writer read journal content, recover a password or key, sign in as someone else, or tamper with a journal undetected. See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) for the design and its known limits.

Out of scope: problems that need an already unlocked device, a malicious browser extension, or control of the server's code (these are listed as known limits), and rate-limit tuning without a practical attack.

## Supported versions

Only the latest release gets security fixes while Tideline is below 1.0.
