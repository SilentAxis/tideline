// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SessionUser } from '$lib/server/sessions';

declare global {
	namespace App {
		interface Error {
			message: string;
		}
		interface Locals {
			user: SessionUser | null;
			sessionToken: string | undefined;
		}
	}
}

export {};
