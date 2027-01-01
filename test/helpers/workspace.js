import { afterEach, beforeEach } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const cliEntry = fileURLToPath(new URL('../../bin.js', import.meta.url));

export function runCli(args, { cwd, entry = cliEntry, nodeFlags = [] } = {}) {
	return spawnSync(process.execPath, [...nodeFlags, entry, ...args], {
		cwd,
		encoding: 'utf8',
		maxBuffer: Infinity,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
}

// Gives every test of the calling file its own temporary folder. The returned runCli and writeFile work inside it.
export function useWorkspace() {
	const state = { workdir: '', target: '', template: '' };

	beforeEach(() => {
		state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-test-'));
		state.target = join(state.workdir, '.editorconfig');
		state.template = join(state.workdir, 'team.editorconfig');
	});

	afterEach(() => {
		// A test may have removed the write permission.
		chmodSync(state.workdir, 0o755);
		rmSync(state.workdir, { recursive: true, force: true });
	});

	return {
		state,
		runCli(args, { entry, nodeFlags } = {}) {
			return runCli(args, { cwd: state.workdir, entry, nodeFlags });
		},
		writeFile(relPath, contents) {
			const full = join(state.workdir, relPath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(full, contents, 'utf8');
			return full;
		},
	};
}
