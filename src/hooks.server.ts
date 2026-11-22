// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit';
import { currentSetupCode } from '$lib/server/accounts';
import { getDb } from '$lib/server/db';
import { startReminders } from '$lib/server/reminders';
import { COOKIE, sessionUser } from '$lib/server/sessions';

export const init: ServerInit = async () => {
	getDb();
	const code = currentSetupCode();
	if (code) {
		console.log('\n  Tideline has no accounts yet.');
		console.log(`  Open /setup and enter this setup code to create the admin account: ${code}\n`);
	}
	startReminders();
};

const SECURITY_HEADERS: Record<string, string> = {
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'Referrer-Policy': 'no-referrer',
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
};

export const handle: Handle = async ({ event, resolve }) => {
	const { request, url } = event;
	const isApi = url.pathname.startsWith('/api/');

	// Cross-site request protection for the JSON API: same origin only.
	if (isApi && request.method !== 'GET' && request.method !== 'HEAD') {
		const origin = request.headers.get('origin');
		if (origin !== url.origin) {
			return new Response(JSON.stringify({ message: 'Requests must come from this site.' }), {
				status: 403,
				headers: { 'content-type': 'application/json' }
			});
		}
	}

	event.locals.sessionToken = event.cookies.get(COOKIE);
	event.locals.user = sessionUser(event.locals.sessionToken);

	const response = await resolve(event);
	for (const [k, v] of Object.entries(SECURITY_HEADERS)) response.headers.set(k, v);
	if (url.protocol === 'https:') response.headers.set('Strict-Transport-Security', 'max-age=31536000');
	if (isApi) response.headers.set('Cache-Control', 'no-store');
	// Pages are checked with the server every time, so a reload always gets the newest app.
	// The scripts they load have content hashes in their names and are cached as usual.
	else if (response.headers.get('content-type')?.startsWith('text/html')) response.headers.set('Cache-Control', 'no-cache');
	return response;
};

export const handleError: HandleServerError = ({ error, status }) => {
	if (status !== 404) console.error(error);
	return { message: status === 404 ? 'Not found.' : 'Something went wrong on the server.' };
};
