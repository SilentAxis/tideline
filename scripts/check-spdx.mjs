// SPDX-License-Identifier: AGPL-3.0-or-later
// Fails if a source file is missing its SPDX license header.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
	.split('\n')
	.filter((f) => /\.(ts|js|mjs|svelte|css|html|md|yml|yaml)$|Dockerfile$/.test(f))
	.filter((f) => !f.startsWith('LICENSES/') && f !== 'LICENSE');
const missing = files.filter((f) => existsSync(f) && !readFileSync(f, 'utf8').slice(0, 400).includes('SPDX-License-Identifier:'));
const data = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'data'], { encoding: 'utf8' })
	.split('\n')
	.filter((f) => f.endsWith('.json'))
	.filter((f) => !existsSync(`${f}.license`));
const all = [...missing, ...data];
if (all.length) {
	console.error('Missing SPDX license information:\n  ' + all.join('\n  '));
	process.exit(1);
}
console.log(`SPDX headers present in ${files.length} files.`);
