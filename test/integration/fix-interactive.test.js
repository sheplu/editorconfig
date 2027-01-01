import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { BUILTIN_BASE_FILE } from '../fixtures/editorconfig.js';
import { runCliInTerminal } from '../helpers/terminal.js';
import { useWorkspace } from '../helpers/workspace.js';

const TAMPERED_CONTENT = BUILTIN_BASE_FILE.replace('indent_size = 4', 'indent_size = 2');

const { state } = useWorkspace();

function runInteractive(args, reply) {
	return runCliInTerminal(args, { cwd: state.workdir, replies: [['Apply these changes?', reply]] });
}

describe('fix mode interactive — accepts fix', () => {
	it('answers "y" and writes the fixed file', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode, output } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'y\r',
		);
		assert.equal(exitCode, 0);
		assert.match(output, /mismatch/u);
		assert.match(readFileSync(state.target, 'utf8'), /^root = true/u);
		assert.match(readFileSync(state.target, 'utf8'), /indent_size = 4/u);
	});

	it('answers "yes" and writes the fixed file', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'yes\r',
		);
		assert.equal(exitCode, 0);
		assert.match(readFileSync(state.target, 'utf8'), /indent_size = 4/u);
	});

	it('answers "Y" (uppercase) and writes the fixed file', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'Y\r',
		);
		assert.equal(exitCode, 0);
		assert.match(readFileSync(state.target, 'utf8'), /indent_size = 4/u);
	});

	it('answers "YES" (uppercase) and writes the fixed file', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'YES\r',
		);
		assert.equal(exitCode, 0);
		assert.match(readFileSync(state.target, 'utf8'), /indent_size = 4/u);
	});
});

describe('fix mode interactive — declines fix', () => {
	it('answers "n" and leaves the file unchanged', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode, output } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'n\r',
		);
		assert.equal(exitCode, 0);
		assert.match(output, /Skipped/u);
		assert.equal(readFileSync(state.target, 'utf8'), TAMPERED_CONTENT);
	});

	it('answers with bare Enter and leaves the file unchanged', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'\r',
		);
		assert.equal(exitCode, 0);
		assert.equal(readFileSync(state.target, 'utf8'), TAMPERED_CONTENT);
	});
});

describe('fix mode interactive — concurrent modification', () => {
	it('aborts when the file changed while the confirmation prompt was pending', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const midEdit = `${TAMPERED_CONTENT}\n[*.py]\nindent_style = space\nindent_size = 4\nmax_line_length = 88\n`;
		const { exitCode, output } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			() => {
				writeFileSync(state.target, midEdit, 'utf8');
				return 'y\r';
			},
		);
		assert.equal(exitCode, 1);
		assert.match(output, /changed while waiting for confirmation/u);
		assert.equal(readFileSync(state.target, 'utf8'), midEdit, 'the concurrent edit must survive');
	});
});

describe('fix mode interactive — nothing to fix', () => {
	it('does not prompt when there are no changes', async () => {
		writeFileSync(state.target, BUILTIN_BASE_FILE, 'utf8');
		const { exitCode, output } = await runInteractive(['--mode=fix', `--path=${state.target}`], 'y\r');
		assert.equal(exitCode, 0);
		assert.match(output, /Nothing to fix/u);
		assert.doesNotMatch(output, /Apply these changes/u);
	});
});

describe('fix mode interactive — EOF at the confirmation prompt', () => {
	it('cancels with exit 1 and leaves the file untouched on Ctrl-D', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode, output } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'\u0004',
		);
		assert.equal(exitCode, 1, `expected a clean cancellation, got exit ${exitCode}:\n${output}`);
		assert.match(output, /Cancelled/u);
		assert.equal(readFileSync(state.target, 'utf8'), TAMPERED_CONTENT);
	});
});

describe('fix mode interactive — Ctrl-C at the confirmation prompt', () => {
	it('cancels with exit 1 and leaves the file untouched', async () => {
		writeFileSync(state.target, TAMPERED_CONTENT, 'utf8');
		const { exitCode, output } = await runInteractive(
			['--mode=fix', `--path=${state.target}`],
			'\u0003',
		);
		assert.equal(exitCode, 1, `expected a clean cancellation, got exit ${exitCode}:\n${output}`);
		assert.match(output, /Cancelled/u);
		assert.equal(readFileSync(state.target, 'utf8'), TAMPERED_CONTENT);
	});
});
