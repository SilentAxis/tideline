// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SessionUser } from '$lib/server/sessions';

declare global {
	namespace App {
		interface Error {
			message: string;
			/** A machine-readable reason, e.g. "code-needed", so the app can react. */
			code?: string;
		}
		interface Locals {
			user: SessionUser | null;
			sessionToken: string | undefined;
		}
	}
}

export {};
