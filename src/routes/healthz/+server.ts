// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from '$lib/server/db';

export const GET = () => {
	getDb().prepare('SELECT 1').get();
	return new Response('ok', { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
};
