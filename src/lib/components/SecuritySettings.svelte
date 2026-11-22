<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import qrcode from 'qrcode-generator';
	import { onMount } from 'svelte';
	import { api } from '$lib/client/api';
	import { addPasskey, me, totpDisable, totpEnable, totpStart, unlockOlderPages, type Me } from '$lib/client/auth';
	import { vault } from '$lib/client/vault.svelte';
	import { deviceName, passkeysSupported } from '$lib/client/webauthn';

	interface Passkey {
		id: string;
		name: string;
		createdAt: string;
		lastUsed: string | null;
		unlocks: boolean;
	}

	let m = $state<Me | null>(null);
	let passkeys = $state<Passkey[]>([]);
	const supported = passkeysSupported();
	const when = (iso: string) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

	async function refresh() {
		m = await me();
		passkeys = (await api<{ passkeys: Passkey[] }>('/api/passkeys')).passkeys;
	}
	onMount(refresh);

	// ---------- passkeys ----------
	let pkOpen = $state(false);
	let pkName = $state('');
	let pkPassword = $state('');
	let pkBusy = $state(false);
	let pkMsg = $state('');
	let pkError = $state('');

	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (!m || !vault.key) return;
		pkBusy = true;
		pkError = pkMsg = '';
		try {
			const unlocks = await addPasskey(m, pkPassword, pkName.trim() || deviceName(), vault.key);
			pkMsg = unlocks
				? 'Passkey added. It can sign you in and unlock your journal.'
				: 'Passkey added, but this browser or passkey can’t unlock the journal with it. It will sign you in, then ask for your password.';
			pkPassword = pkName = '';
			pkOpen = false;
			await refresh();
		} catch (err) {
			pkError = (err as Error).name === 'NotAllowedError' ? 'The passkey request was cancelled or timed out.' : (err as Error).message;
		} finally {
			pkBusy = false;
		}
	}

	let confirmRemove = $state<string | null>(null);
	async function remove(id: string) {
		await api(`/api/passkeys/${encodeURIComponent(id)}`, 'DELETE');
		confirmRemove = null;
		await refresh();
	}

	// ---------- authenticator app ----------
	let totpStep = $state<'idle' | 'password' | 'scan' | 'off'>('idle');
	let totpPassword = $state('');
	let totpCode = $state('');
	let totpSecret = $state('');
	let totpQr = $state<{ size: number; cells: [number, number][] } | null>(null);
	let totpBusy = $state(false);
	let totpError = $state('');
	let totpMsg = $state('');

	async function totpBegin(e: SubmitEvent) {
		e.preventDefault();
		if (!m) return;
		totpBusy = true;
		totpError = '';
		try {
			const r = await totpStart(m, totpPassword);
			totpPassword = '';
			totpSecret = r.secret.match(/.{1,4}/g)!.join(' ');
			const qr = qrcode(0, 'M');
			qr.addData(r.uri);
			qr.make();
			const n = qr.getModuleCount();
			const cells: [number, number][] = [];
			for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) cells.push([x, y]);
			totpQr = { size: n, cells };
			totpStep = 'scan';
		} catch (err) {
			totpError = (err as Error).message;
		} finally {
			totpBusy = false;
		}
	}

	async function totpConfirm(e: SubmitEvent) {
		e.preventDefault();
		totpBusy = true;
		totpError = '';
		try {
			await totpEnable(totpCode);
			totpCode = totpSecret = '';
			totpQr = null;
			totpStep = 'idle';
			totpMsg = 'Authenticator app is on. You’ll need a code whenever you sign in with your password.';
			await refresh();
		} catch (err) {
			totpError = (err as Error).message;
		} finally {
			totpBusy = false;
		}
	}

	async function totpTurnOff(e: SubmitEvent) {
		e.preventDefault();
		if (!m) return;
		totpBusy = true;
		totpError = '';
		try {
			await totpDisable(m, totpPassword);
			totpPassword = '';
			totpStep = 'idle';
			totpMsg = 'Authenticator app is off.';
			await refresh();
		} catch (err) {
			totpError = (err as Error).message;
		} finally {
			totpBusy = false;
		}
	}

	// ---------- older pages ----------
	let oldCode = $state('');
	let oldBusy = $state(false);
	let oldError = $state('');
	let oldMsg = $state('');

	async function unlockOld(e: SubmitEvent) {
		e.preventDefault();
		if (!m || !vault.key) return;
		oldBusy = true;
		oldError = oldMsg = '';
		try {
			// Try the newest locked generation first; most people only have one.
			let done = false;
			for (const gen of [...m.lockedGens].reverse()) {
				try {
					vault.oldKeys.set(gen, await unlockOlderPages(gen, oldCode, vault.key));
					done = true;
					break;
				} catch {
					/* try the next one */
				}
			}
			if (!done) throw new Error('That recovery code doesn’t match your older pages. Check it and try again.');
			oldCode = '';
			oldMsg = 'Older pages unlocked. They’ll open as normal from now on.';
			await refresh();
		} catch (err) {
			oldError = (err as Error).message;
		} finally {
			oldBusy = false;
		}
	}
</script>

{#if m && m.passkeys === 0 && !m.totpEnabled}
	<div class="warning">Protect your sign-in: add a passkey, or turn on an authenticator app, below.</div>
{/if}

<section class="card" aria-labelledby="pk-h">
	<h2 id="pk-h">Passkeys</h2>
	<p class="muted small">Sign in and unlock with Face ID, Touch ID, Windows Hello, your phone or a security key. No password to type.</p>
	{#if !supported}
		<p class="warning small">This browser doesn’t support passkeys.</p>
	{/if}
	{#if passkeys.length}
		<ul class="list">
			{#each passkeys as p (p.id)}
				<li>
					<span>
						<b>{p.name}</b>
						<span class="pill" class:off={!p.unlocks}>{p.unlocks ? 'Unlocks' : 'Signs in only'}</span>
						<br /><span class="muted small">Added {when(p.createdAt)}{p.lastUsed ? ` · last used ${when(p.lastUsed)}` : ''}</span>
					</span>
					{#if confirmRemove === p.id}
						<span class="row">
							<button class="btn small danger" onclick={() => remove(p.id)}>Remove</button>
							<button class="btn small" onclick={() => (confirmRemove = null)}>Keep</button>
						</span>
					{:else}
						<button class="btn small" onclick={() => (confirmRemove = p.id)}>Remove</button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#if pkMsg}<p class="notice" role="status">{pkMsg}</p>{/if}
	{#if pkOpen}
		<form class="inner" onsubmit={add}>
			<label class="field" for="pk-name">Name<input id="pk-name" bind:value={pkName} placeholder={deviceName()} maxlength="60" /></label>
			<label class="field" for="pk-pw"
				>Your password
				<input id="pk-pw" type="password" bind:value={pkPassword} autocomplete="current-password" required />
				<span class="hint">Adding a passkey needs your password, so someone using your unlocked device can’t add their own.</span>
			</label>
			{#if pkError}<p class="error" role="alert">{pkError}</p>{/if}
			<div class="row">
				<button class="btn primary" disabled={pkBusy}>{pkBusy ? 'Waiting for your passkey…' : 'Add passkey'}</button>
				<button class="btn" type="button" onclick={() => (pkOpen = false)}>Cancel</button>
			</div>
			<p class="muted small">Your device may ask you twice: once to create the passkey, once to set it up for unlocking.</p>
		</form>
	{:else if supported}
		<button class="btn" onclick={() => ((pkOpen = true), (pkMsg = ''))}>Add a passkey</button>
	{/if}
</section>

<section class="card" aria-labelledby="totp-h">
	<h2 id="totp-h">Authenticator app</h2>
	<p class="muted small">A 6-digit code from an app such as Google Authenticator, 1Password or Aegis, needed when you sign in with your password. Passkeys don’t need it.</p>
	{#if totpMsg}<p class="notice" role="status">{totpMsg}</p>{/if}

	{#if totpStep === 'idle'}
		<div class="row spread">
			<span class="pill" class:off={!m?.totpEnabled}>{m?.totpEnabled ? 'On' : 'Off'}</span>
			{#if m?.totpEnabled}
				<button class="btn small" onclick={() => ((totpStep = 'off'), (totpMsg = ''))}>Turn off</button>
			{:else}
				<button class="btn" onclick={() => ((totpStep = 'password'), (totpMsg = ''))}>Set up</button>
			{/if}
		</div>
	{:else if totpStep === 'password' || totpStep === 'off'}
		<form class="inner" onsubmit={totpStep === 'password' ? totpBegin : totpTurnOff}>
			<label class="field" for="totp-pw">Your password<input id="totp-pw" type="password" bind:value={totpPassword} autocomplete="current-password" required /></label>
			{#if totpError}<p class="error" role="alert">{totpError}</p>{/if}
			<div class="row">
				<button class="btn primary" disabled={totpBusy}>{totpStep === 'password' ? 'Continue' : 'Turn off authenticator app'}</button>
				<button class="btn" type="button" onclick={() => ((totpStep = 'idle'), (totpError = ''))}>Cancel</button>
			</div>
		</form>
	{:else if totpStep === 'scan' && totpQr}
		<form class="inner" onsubmit={totpConfirm}>
			<p>Scan this with your authenticator app, or type the key in by hand.</p>
			<svg class="qr" viewBox="-4 -4 {totpQr.size + 8} {totpQr.size + 8}" role="img" aria-label="QR code for your authenticator app">
				<rect x="-4" y="-4" width={totpQr.size + 8} height={totpQr.size + 8} fill="#fff" />
				{#each totpQr.cells as [x, y] (`${x},${y}`)}<rect {x} {y} width="1.02" height="1.02" fill="#000" />{/each}
			</svg>
			<div class="code small">{totpSecret}</div>
			<label class="field" for="totp-code"
				>Code from the app
				<input id="totp-code" bind:value={totpCode} inputmode="numeric" autocomplete="one-time-code" maxlength="8" required />
			</label>
			{#if totpError}<p class="error" role="alert">{totpError}</p>{/if}
			<div class="row">
				<button class="btn primary" disabled={totpBusy}>Turn on</button>
				<button class="btn" type="button" onclick={() => ((totpStep = 'idle'), (totpQr = null), (totpError = ''))}>Cancel</button>
			</div>
		</form>
	{/if}
</section>

{#if m?.lockedGens.length}
	<section class="card" id="older-pages" aria-labelledby="old-h">
		<h2 id="old-h">Older pages are locked</h2>
		<p>Your password was reset, so pages written before then are still locked with your old journal key. Enter the recovery code you had <b>before</b> the reset to unlock them.</p>
		<form class="inner" onsubmit={unlockOld}>
			<label class="field" for="old-code"
				>Old recovery code
				<input id="old-code" bind:value={oldCode} autocomplete="off" autocapitalize="characters" spellcheck="false" required />
			</label>
			{#if oldError}<p class="error" role="alert">{oldError}</p>{/if}
			<button class="btn primary" disabled={oldBusy}>{oldBusy ? 'Unlocking…' : 'Unlock older pages'}</button>
		</form>
	</section>
{:else if oldMsg}
	<p class="notice" role="status">{oldMsg}</p>
{/if}

<style>
	h2 {
		font-size: 1.1rem;
	}
	.inner {
		display: grid;
		gap: 12px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
	}
	.list li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		padding: 10px 0;
		border-top: 1px solid var(--line);
	}
	.pill {
		font-size: 0.72rem;
		font-weight: 700;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--accent-soft);
		margin-left: 6px;
		white-space: nowrap;
	}
	.pill.off {
		background: var(--surface-2);
		color: var(--muted);
	}
	.qr {
		width: 200px;
		max-width: 100%;
		height: auto;
		border-radius: 8px;
		justify-self: center;
	}
</style>
