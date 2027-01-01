import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUILTIN_BASE_FILE, PYTHON_SECTION } from '../fixtures/editorconfig.js';
import { runCli } from './template-helpers.js';

const GO_SECTION = '[*.go]\nindent_style = tab\nindent_size = 4\n';
const PYTHON_FIRST = `${BUILTIN_BASE_FILE}\n${PYTHON_SECTION}\n${GO_SECTION}`;
const GO_FIRST = `${BUILTIN_BASE_FILE}\n${GO_SECTION}\n${PYTHON_SECTION}`;

const state = { workdir: '', target: '' };

beforeEach(() => {
	state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-fix-order-'));
	state.target = join(state.workdir, '.editorconfig');
});

afterEach(() => {
	rmSync(state.workdir, { recursive: true, force: true });
});

function withoutRoot(content) {
	return content.replace('root = true', 'root = false');
}

function headersAfterFix(content, flags = []) {
	writeFileSync(state.target, content, 'utf8');
	const result = runCli(['--mode=fix', `--path=${state.target}`, '--overwrite', ...flags]);
	assert.equal(result.status, 0, result.stderr);
	return readFileSync(state.target, 'utf8').match(/^\[.*\]$/gmu);
}

describe('fix mode — section order', () => {
	it('keeps the order of the language sections', () => {
		assert.deepEqual(headersAfterFix(withoutRoot(PYTHON_FIRST)), ['[*]', '[*.py]', '[*.go]']);
		assert.deepEqual(headersAfterFix(withoutRoot(GO_FIRST)), ['[*]', '[*.go]', '[*.py]']);
	});

	it('adds missing sections at the end', () => {
		assert.deepEqual(headersAfterFix(PYTHON_FIRST, ['--languages=md,go']), ['[*]', '[*.py]', '[*.go]', '[*.md]']);
	});

	it('keeps the position of the last copy of a duplicated section', () => {
		assert.deepEqual(headersAfterFix(`${PYTHON_FIRST}\n${PYTHON_SECTION}`), ['[*]', '[*.go]', '[*.py]']);
	});
});
