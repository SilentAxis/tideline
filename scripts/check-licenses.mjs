// SPDX-License-Identifier: AGPL-3.0-or-later
// Fails if any production dependency has a license that isn't compatible with AGPL-3.0.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set(['MIT', 'MIT-0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'CC0-1.0', 'Unlicense', 'BlueOak-1.0.0', 'AGPL-3.0-or-later', 'GPL-3.0-or-later', 'LGPL-3.0-or-later', 'MPL-2.0']);

const tree = JSON.parse(execFileSync('npm', ['ls', '--omit=dev', '--all', '--json', '--long'], { encoding: 'utf8', maxBuffer: 64e6 }));
const bad = [];
const seen = new Set();
function walk(deps = {}) {
	for (const [name, info] of Object.entries(deps)) {
		const id = `${name}@${info.version}`;
		if (seen.has(id)) continue;
		seen.add(id);
		let license = info.license;
		if (!license && info.path) {
			try {
				license = JSON.parse(readFileSync(join(info.path, 'package.json'), 'utf8')).license;
			} catch {}
		}
		const ok = typeof license === 'string' && license.replace(/[()]/g, '').split(/\s+OR\s+/).some((l) => ALLOWED.has(l.trim()));
		if (!ok) bad.push(`${id}: ${license ?? 'no license'}`);
		walk(info.dependencies);
	}
}
walk(tree.dependencies);
if (bad.length) {
	console.error('Dependencies with licenses that need review:\n  ' + bad.join('\n  '));
	process.exit(1);
}
console.log(`All ${seen.size} production dependencies have compatible licenses.`);
