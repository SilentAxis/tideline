// SPDX-License-Identifier: AGPL-3.0-or-later
// A small WebAuthn wrapper. It's written here (not taken from a library) for one reason:
// the PRF output is the secret that unlocks the journal, and it must never be sent to the server.
// `toJSON` below builds the response by hand and always sends empty extension results.

import { fromB64, toB64 } from '$lib/crypto/encoding';
import { prfSalt } from '$lib/crypto/keys';

type Json = Record<string, unknown>;
const b = (s: string) => fromB64(s) as Uint8Array<ArrayBuffer>;

export function passkeysSupported(): boolean {
	return typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;
}

export interface CreateResult {
	response: Json;
	prf: Uint8Array | null;
}

export async function createPasskey(options: Json): Promise<CreateResult> {
	const o = options as {
		challenge: string;
		rp: PublicKeyCredentialRpEntity;
		user: { id: string; name: string; displayName: string };
		pubKeyCredParams: PublicKeyCredentialParameters[];
		timeout?: number;
		excludeCredentials?: { id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }[];
		authenticatorSelection?: AuthenticatorSelectionCriteria;
	};
	const salt = await prfSalt();
	const cred = (await navigator.credentials.create({
		publicKey: {
			challenge: b(o.challenge),
			rp: o.rp,
			user: { id: b(o.user.id), name: o.user.name, displayName: o.user.displayName },
			pubKeyCredParams: o.pubKeyCredParams,
			timeout: o.timeout,
			excludeCredentials: (o.excludeCredentials ?? []).map((c) => ({ ...c, id: b(c.id) })),
			authenticatorSelection: o.authenticatorSelection,
			attestation: 'none',
			extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs
		}
	})) as PublicKeyCredential | null;
	if (!cred) throw new Error('Adding the passkey was cancelled.');
	const r = cred.response as AuthenticatorAttestationResponse;
	return {
		response: {
			id: cred.id,
			rawId: toB64(new Uint8Array(cred.rawId)),
			type: cred.type,
			authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
			clientExtensionResults: {},
			response: {
				clientDataJSON: toB64(new Uint8Array(r.clientDataJSON)),
				attestationObject: toB64(new Uint8Array(r.attestationObject)),
				transports: typeof r.getTransports === 'function' ? r.getTransports() : []
			}
		},
		prf: prfOf(cred)
	};
}

export interface GetResult {
	id: string;
	response: Json;
	prf: Uint8Array | null;
}

/** Sign in with a passkey. `allow` limits it to certain passkeys (empty = any passkey for this site). */
export async function usePasskey(options: Json, allow?: string[]): Promise<GetResult> {
	const o = options as {
		challenge: string;
		rpId?: string;
		timeout?: number;
		allowCredentials?: { id: string; type: 'public-key'; transports?: AuthenticatorTransport[] }[];
	};
	const salt = await prfSalt();
	const list = allow ? allow.map((id) => ({ id, type: 'public-key' as const })) : (o.allowCredentials ?? []);
	const cred = (await navigator.credentials.get({
		publicKey: {
			challenge: b(o.challenge),
			rpId: o.rpId,
			timeout: o.timeout,
			userVerification: 'required',
			allowCredentials: list.map((c) => ({ ...c, id: b(c.id) })),
			extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs
		}
	})) as PublicKeyCredential | null;
	if (!cred) throw new Error('Using the passkey was cancelled.');
	const r = cred.response as AuthenticatorAssertionResponse;
	return {
		id: cred.id,
		response: {
			id: cred.id,
			rawId: toB64(new Uint8Array(cred.rawId)),
			type: cred.type,
			authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
			clientExtensionResults: {},
			response: {
				clientDataJSON: toB64(new Uint8Array(r.clientDataJSON)),
				authenticatorData: toB64(new Uint8Array(r.authenticatorData)),
				signature: toB64(new Uint8Array(r.signature)),
				userHandle: r.userHandle ? toB64(new Uint8Array(r.userHandle)) : undefined
			}
		},
		prf: prfOf(cred)
	};
}

function prfOf(cred: PublicKeyCredential): Uint8Array | null {
	const ext = cred.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer | ArrayBufferView } } };
	const first = ext.prf?.results?.first;
	if (!first) return null;
	return first instanceof ArrayBuffer ? new Uint8Array(first) : new Uint8Array(first.buffer, first.byteOffset, first.byteLength);
}

/** A friendly default name for a new passkey, from the browser. */
export function deviceName(): string {
	const ua = navigator.userAgent;
	const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'This device';
	const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
	return browser ? `${os} · ${browser}` : os;
}
