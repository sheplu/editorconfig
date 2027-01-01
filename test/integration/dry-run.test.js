import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node-pty';

const cliEntry = fileURLToPath(new URL('../../index.js', import.meta.url));
const PROMPT_TIMEOUT_MS = 5000;
const PREVIOUS = 'previous content';

const state = { workdir: '', target: '' };

beforeEach(() => {
	state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-dry-'));
	state.target = join(state.workdir, '.editorconfig');
});

afterEach(() => {
	rmSync(state.workdir, { recursive: true, force: true });
});

function runCli(args) {
	return spawnSync(process.execPath, [cliEntry, ...args], {
		cwd: state.workdir,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
	});
}

// Runs the CLI in a terminal with only stdout redirected to a file, like `editorconfig … > file`.
function runRedirected(outputName, reply) {
	return new Promise((resolve, reject) => {
		const script = '"$0" "$1" --mode=write --dry-run > "$2"';
		const proc = spawn('/bin/sh', ['-c', script, process.execPath, cliEntry, outputName], { cwd: state.workdir });
		let terminal = '';
		let replied = false;
		const timer = setTimeout(() => {
			proc.kill();
			reject(new Error(`no answer after ${PROMPT_TIMEOUT_MS}ms. Output so far:\n${terminal}`));
		}, PROMPT_TIMEOUT_MS);
		proc.onData((chunk) => {
			terminal += chunk;
			if (!replied && /Languages\?/u.test(terminal)) {
				replied = true;
				proc.write(reply);
			}
		});
		proc.onExit(({ exitCode }) => {
			clearTimeout(timer);
			resolve({ exitCode, terminal });
		});
	});
}

describe('write --dry-run', () => {
	it('prints exactly what write creates, and creates nothing', () => {
		const dry = runCli(['--mode=write', '--languages=js,md', '--dry-run']);
		assert.equal(dry.status, 0, dry.stderr);
		assert.equal(dry.stderr, '');
		assert.deepEqual(readdirSync(state.workdir), []);

		const written = runCli(['--mode=write', '--languages=js,md']);
		assert.equal(written.status, 0, written.stderr);
		assert.equal(dry.stdout, readFileSync(state.target, 'utf8'));
	});

	it('leaves an existing file alone, even with --overwrite', () => {
		writeFileSync(state.target, PREVIOUS, 'utf8');
		for (const extra of [[], ['--overwrite']]) {
			const dry = runCli(['--mode=write', '--dry-run', ...extra]);
			assert.equal(dry.status, 0, dry.stderr);
			assert.match(dry.stdout, /^root = true/u);
			assert.equal(readFileSync(state.target, 'utf8'), PREVIOUS);
		}
	});

	it('follows --preset', () => {
		const standard = runCli(['--mode=write', '--dry-run']);
		const minimal = runCli(['--mode=write', '--dry-run', '--preset=minimal']);
		assert.equal(minimal.status, 0, minimal.stderr);
		assert.notEqual(minimal.stdout, standard.stdout);
	});

	it('asks for the languages on stderr, so redirected output stays clean', async () => {
		const { exitCode, terminal } = await runRedirected('out.txt', 'js\r');
		assert.equal(exitCode, 0, terminal);
		const expected = runCli(['--mode=write', '--languages=js', '--dry-run']).stdout;
		assert.equal(readFileSync(join(state.workdir, 'out.txt'), 'utf8'), expected);
		assert.deepEqual(readdirSync(state.workdir), ['out.txt']);
	});
});

describe('--dry-run outside write mode', () => {
	for (const mode of ['check', 'fix']) {
		it(`is rejected with --mode=${mode}`, () => {
			writeFileSync(state.target, PREVIOUS, 'utf8');
			const result = runCli([`--mode=${mode}`, '--dry-run', '--overwrite']);
			assert.equal(result.status, 1);
			assert.match(result.stderr, /--dry-run is only supported with --mode=write/u);
			assert.equal(readFileSync(state.target, 'utf8'), PREVIOUS);
		});
	}
});
