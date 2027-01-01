import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runFix } from '../../index.js';
import { logger } from '../../src/utils/logger.js';
import { BUILTIN_BASE_FILE, PYTHON_SECTION } from '../fixtures/editorconfig.js';

const CLEAN = `${BUILTIN_BASE_FILE}\n${PYTHON_SECTION}`;
const DRIFTED = CLEAN.replace('indent_size = 4', 'indent_size = 3');

const state = { workdir: '', target: '', log: logger.log, exitCode: 0 };

function failOnOutput() {
	throw new Error('a library call must not print');
}

beforeEach(() => {
	state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-run-fix-'));
	state.target = join(state.workdir, '.editorconfig');
	state.log = logger.log;
	state.exitCode = process.exitCode;
	logger.log = failOnOutput;
});

afterEach(() => {
	logger.log = state.log;
	assert.equal(process.exitCode, state.exitCode, 'a library call must not set the exit code');
	rmSync(state.workdir, { recursive: true, force: true });
});

describe('runFix — library use', () => {
	it('fixes a file without a language list', async () => {
		writeFileSync(state.target, DRIFTED, 'utf8');
		const result = await runFix({ path: state.target, overwrite: true });
		assert.deepEqual(result, { needsFix: true, written: true, changes: [{ header: '[*]', status: 'mismatch' }] });
		assert.equal(readFileSync(state.target, 'utf8'), CLEAN);
	});

	it('only reports the changes without overwrite', async () => {
		writeFileSync(state.target, DRIFTED, 'utf8');
		const result = await runFix({ path: state.target });
		assert.equal(result.needsFix, true);
		assert.equal(result.written, false);
		assert.equal(readFileSync(state.target, 'utf8'), DRIFTED);
	});

	it('leaves a file that needs no fix alone', async () => {
		writeFileSync(state.target, CLEAN, 'utf8');
		const result = await runFix({ path: state.target, overwrite: true });
		assert.deepEqual(result, { needsFix: false, written: false, changes: [] });
	});

	it('adds the languages it is given', async () => {
		writeFileSync(state.target, CLEAN, 'utf8');
		const result = await runFix({ path: state.target, parsedLanguages: ['md'] });
		assert.deepEqual(result.changes, [{ header: '[*.md]', status: 'missing' }]);
	});

	it('rejects when the file does not exist', async () => {
		await assert.rejects(runFix({ path: state.target }), /does not exist/u);
	});
});
