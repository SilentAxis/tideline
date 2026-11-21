// SPDX-License-Identifier: AGPL-3.0-or-later
// Thin JSON client. `fetcher` can be swapped in tests to inspect exactly what leaves the device.

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string,
		public code?: string
	) {
		super(message);
	}
}

let fetcher: typeof fetch = (...args) => fetch(...args);

export function setFetcher(f: typeof fetch): void {
	fetcher = f;
}

export async function api<T = Record<string, unknown>>(path: string, method = 'GET', payload?: unknown): Promise<T> {
	const res = await fetcher(path, {
		method,
		headers: payload === undefined ? {} : { 'content-type': 'application/json' },
		body: payload === undefined ? undefined : JSON.stringify(payload),
		credentials: 'same-origin'
	});
	let data: Record<string, unknown> = {};
	try {
		data = await res.json();
	} catch {
		/* empty or non-JSON body */
	}
	if (!res.ok)
		throw new ApiError(
			res.status,
			typeof data.message === 'string' ? data.message : `Request failed (${res.status}).`,
			typeof data.code === 'string' ? data.code : undefined
		);
	return data as T;
}
