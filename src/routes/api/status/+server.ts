// SPDX-License-Identifier: AGPL-3.0-or-later
import { userCount } from '$lib/server/accounts';
import { config } from '$lib/server/config';
import { json } from '$lib/server/http';

export const GET = ({ locals }) => json({ setupNeeded: userCount() === 0, signedIn: !!locals.user, sourceUrl: config.sourceUrl });
