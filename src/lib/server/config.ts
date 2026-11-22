// SPDX-License-Identifier: AGPL-3.0-or-later
// All settings come from environment variables, so nothing is specific to one install.
// See .env.example for the full list.

import { resolve } from 'node:path';

function int(name: string, fallback: number): number {
	const v = process.env[name];
	if (!v) return fallback;
	const n = Number.parseInt(v, 10);
	if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive whole number`);
	return n;
}

export const config = {
	/** Where the SQLite database lives. Mount a volume here in Docker. */
	get dataDir() {
		return resolve(process.env.DATA_DIR || './data-dev');
	},
	/** Optional fixed setup code for the first admin. Otherwise one is printed to the log. */
	get setupCode() {
		return process.env.SETUP_CODE || '';
	},
	/** Days a sign-in lasts without being used. */
	get sessionIdleDays() {
		return int('SESSION_IDLE_DAYS', 14);
	},
	/** Hours an invite link stays valid. */
	get inviteHours() {
		return int('INVITE_HOURS', 48);
	},
	/** Link to this install's source code, shown in Settings (AGPL-3.0 section 13). */
	get sourceUrl() {
		return process.env.SOURCE_URL || '';
	},
	/** Behind a reverse proxy that sets X-Forwarded-For, set to 1 so rate limits see the real address. */
	get trustProxy() {
		return process.env.TRUST_PROXY === '1';
	},
	/** The address people open, used for the link in reminders. */
	get origin() {
		return (process.env.ORIGIN || '').replace(/\/+$/, '');
	},
	/** Email reminders: smtp://user:password@host:587 or smtps://…:465. Empty turns email off. */
	get smtpUrl() {
		return process.env.SMTP_URL || '';
	},
	/** The From address on reminder emails. */
	get mailFrom() {
		return process.env.MAIL_FROM || '';
	},
	/** iMessage reminders through a BlueBubbles server, e.g. http://192.168.1.20:1234. Empty turns them off. */
	get blueBubblesUrl() {
		return (process.env.BLUEBUBBLES_URL || '').replace(/\/+$/, '');
	},
	get blueBubblesPassword() {
		return process.env.BLUEBUBBLES_PASSWORD || '';
	},
	/** "apple-script" works on every BlueBubbles server; "private-api" if you've turned that on. */
	get blueBubblesMethod() {
		return process.env.BLUEBUBBLES_METHOD === 'private-api' ? 'private-api' : 'apple-script';
	},
	/** Set to 0 to stop this server sending reminders (for example on a second copy). */
	get remindersOn() {
		return process.env.REMINDERS !== '0';
	}
};
