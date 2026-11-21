<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { passwordProblem } from '$lib/client/auth';

	interface Props {
		submitLabel: string;
		busy?: boolean;
		error?: string;
		showSetupCode?: boolean;
		onsubmit: (v: { setupCode: string; displayName: string; username: string; password: string }) => void;
	}
	let { submitLabel, busy = false, error = '', showSetupCode = false, onsubmit }: Props = $props();

	let setupCode = $state('');
	let displayName = $state('');
	let username = $state('');
	let password = $state('');
	let confirm = $state('');
	let localError = $state('');

	function submit(e: SubmitEvent) {
		e.preventDefault();
		localError = '';
		const u = username.trim().toLowerCase();
		if (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(u)) {
			localError = 'Usernames are 2 to 32 letters, numbers, dots, dashes or underscores.';
			return;
		}
		const problem = passwordProblem(password, u);
		if (problem) {
			localError = problem;
			return;
		}
		if (password !== confirm) {
			localError = 'The two passwords don’t match.';
			return;
		}
		onsubmit({ setupCode: setupCode.trim(), displayName: displayName.trim(), username: u, password });
	}
</script>

<form class="card" onsubmit={submit}>
	{#if showSetupCode}
		<label class="field" for="setupCode"
			>Setup code
			<input id="setupCode" bind:value={setupCode} autocomplete="off" required />
			<span class="hint">Printed in the server log when Tideline starts with no accounts.</span>
		</label>
	{/if}
	<label class="field" for="displayName"
		>Your name
		<input id="displayName" bind:value={displayName} maxlength="40" autocomplete="name" required />
		<span class="hint">How other family members see you, for example in the admin list.</span>
	</label>
	<label class="field" for="username"
		>Username
		<input id="username" bind:value={username} autocomplete="username" autocapitalize="none" spellcheck="false" required />
	</label>
	<label class="field" for="password"
		>Password
		<input id="password" type="password" bind:value={password} autocomplete="new-password" required />
		<span class="hint">At least 10 characters. A few unrelated words is strong and easy to remember.</span>
	</label>
	<label class="field" for="confirm"
		>Type it again
		<input id="confirm" type="password" bind:value={confirm} autocomplete="new-password" required />
	</label>
	{#if localError || error}<p class="error" role="alert">{localError || error}</p>{/if}
	<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Working…' : submitLabel}</button>
</form>
