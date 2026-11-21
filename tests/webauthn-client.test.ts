// SPDX-License-Identifier: AGPL-3.0-or-later
// The PRF output unlocks the journal. This checks it's handed back to the app but never put
// into what gets sent to the server.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toB64 } from '$lib/crypto/encoding';
import { createPasskey, usePasskey } from '$lib/client/webauthn';

const PRF = new Uint8Array(32).fill(0xab);
const buf = (n: number) => new Uint8Array(n).fill(1).buffer;

function fakeCredential(kind: 'create' | 'get') {
	return {
		id: 'cred-1',
		rawId: buf(16),
		type: 'public-key',
		authenticatorAttachment: 'platform',
		response:
			kind === 'create'
				? { clientDataJSON: buf(10), attestationObject: buf(20), getTransports: () => ['internal'] }
				: { clientDataJSON: buf(10), authenticatorData: buf(37), signature: buf(64), userHandle: buf(16) },
		getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: PRF.buffer } } })
	};
}

afterEach(() => vi.unstubAllGlobals());

describe('passkey wrapper', () => {
	it('returns the PRF output but leaves it out of the server response', async () => {
		vi.stubGlobal('navigator', {
			credentials: { create: async () => fakeCredential('create'), get: async () => fakeCredential('get') },
			userAgent: 'test'
		});
		const created = await createPasskey({
			challenge: toB64(new Uint8Array(32)),
			rp: { id: 'example.com', name: 'Tideline' },
			user: { id: toB64(new Uint8Array(16)), name: 'alex', displayName: 'Alex' },
			pubKeyCredParams: [{ type: 'public-key', alg: -7 }]
		});
		expect(created.prf).toEqual(PRF);
		const used = await usePasskey({ challenge: toB64(new Uint8Array(32)), rpId: 'example.com' });
		expect(used.prf).toEqual(PRF);

		for (const sent of [JSON.stringify(created.response), JSON.stringify(used.response)]) {
			expect(sent).not.toContain(toB64(PRF));
			expect(sent).not.toContain('"prf"');
			expect(JSON.parse(sent).clientExtensionResults).toEqual({});
		}
	});
});
