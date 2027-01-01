import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInTerminal } from '../helpers/terminal.js';
import { cliEntry, useWorkspace } from '../helpers/workspace.js';

const PREVIOUS = 'previous content';

const { runCli, state } = useWorkspace();

// Only stdout is redirected to a file, like `editorconfig … > file`.
function runRedirected(outputName, reply) {
	return runInTerminal({
		command: '/bin/sh',
		args: ['-c', '"$0" "$1" --mode=write --dry-run > "$2"', process.execPath, cliEntry, outputName],
		cwd: state.workdir,
		replies: [['Languages?', reply]],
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
		const { exitCode, output } = await runRedirected('out.txt', 'js\r');
		assert.equal(exitCode, 0, output);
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
