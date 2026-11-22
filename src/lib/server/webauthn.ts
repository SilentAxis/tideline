// SPDX-License-Identifier: AGPL-3.0-or-later
// Passkeys (WebAuthn). The server checks signatures and stores public keys only.
// The secret that unlocks the journal (the PRF output) stays on the device; the server only
// stores the journal key wrapped by it.

import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse
} from '@simplewebauthn/server';
import type { RequestEvent } from '@sveltejs/kit';
import { addPasskey, getPasskey, listPasskeys, touchPasskey, userForPasskey, webauthnUserId, type PasskeyRow } from './accounts';
import { token } from './secrets';
import type { SessionUser } from './sessions';

const challenges = new Map<string, { challenge: string; userId: number | null; expires: number }>();

function remember(challenge: string, userId: number | null): string {
	const id = token(18);
	challenges.set(id, { challenge, userId, expires: Date.now() + 5 * 60_000 });
	if (challenges.size > 1000) for (const [k, v] of challenges) if (v.expires < Date.now()) challenges.delete(k);
	return id;
}

function take(id: string): { challenge: string; userId: number | null } | null {
	const c = challenges.get(id);
	challenges.delete(id);
	return c && c.expires > Date.now() ? c : null;
}

export function rp(event: RequestEvent) {
	return { rpID: event.url.hostname, origin: event.url.origin };
}

export async function registrationOptions(event: RequestEvent, user: SessionUser) {
	const { rpID } = rp(event);
	const options = await generateRegistrationOptions({
		rpName: 'Tideline',
		rpID,
		userName: user.username,
		userDisplayName: user.displayName,
		userID: new Uint8Array(webauthnUserId(user.id)),
		attestationType: 'none',
		excludeCredentials: listPasskeys(user.id).map((p) => ({ id: p.id, transports: p.transports })),
		authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
	});
	return { challengeId: remember(options.challenge, user.id), options };
}

export async function finishRegistration(
	event: RequestEvent,
	user: SessionUser,
	challengeId: string,
	response: unknown,
	name: string,
	wrappedKey: Uint8Array | null
): Promise<boolean> {
	const c = take(challengeId);
	if (!c || c.userId !== user.id) return false;
	const { rpID, origin } = rp(event);
	const v = await verifyRegistrationResponse({
		response: response as never,
		expectedChallenge: c.challenge,
		expectedOrigin: origin,
		expectedRPID: rpID,
		requireUserVerification: true
	});
	if (!v.verified) return false;
	const cred = v.registrationInfo.credential;
	addPasskey({
		id: cred.id,
		userId: user.id,
		publicKey: new Uint8Array(cred.publicKey),
		counter: cred.counter,
		transports: (cred.transports as string[] | undefined) ?? [],
		name,
		wrappedKey
	});
	return true;
}

/** Options for signing in. With a user (unlocking an existing session), only their passkeys are offered. */
export async function authenticationOptions(event: RequestEvent, user: SessionUser | null) {
	const { rpID } = rp(event);
	const options = await generateAuthenticationOptions({
		rpID,
		userVerification: 'required',
		allowCredentials: user ? listPasskeys(user.id).map((p) => ({ id: p.id, transports: p.transports })) : []
	});
	return { challengeId: remember(options.challenge, user?.id ?? null), options };
}

export async function finishAuthentication(
	event: RequestEvent,
	challengeId: string,
	response: { id?: unknown }
): Promise<{ user: SessionUser; passkey: PasskeyRow } | null> {
	const c = take(challengeId);
	if (!c || typeof response?.id !== 'string') return null;
	const passkey = getPasskey(response.id);
	if (!passkey) return null;
	if (c.userId !== null && c.userId !== passkey.userId) return null;
	const { rpID, origin } = rp(event);
	let v;
	try {
		v = await verifyAuthenticationResponse({
			response: response as never,
			expectedChallenge: c.challenge,
			expectedOrigin: origin,
			expectedRPID: rpID,
			credential: { id: passkey.id, publicKey: new Uint8Array(passkey.publicKey), counter: passkey.counter, transports: passkey.transports as never },
			requireUserVerification: true
		});
	} catch {
		return null;
	}
	if (!v.verified) return null;
	touchPasskey(passkey.id, v.authenticationInfo.newCounter);
	const user = userForPasskey(passkey);
	return user ? { user, passkey } : null;
}
