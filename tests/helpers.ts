// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KdfParams } from '$lib/crypto/keys';

/** Cheap Argon2id settings so tests run fast. Never used outside tests. */
export const FAST_KDF: KdfParams = { alg: 'argon2id', memoryKiB: 1024, iterations: 2, parallelism: 1 };
