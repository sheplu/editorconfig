import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUILTIN_BASE_BODY, BUILTIN_BASE_FILE, PYTHON_SECTION } from '../fixtures/editorconfig.js';
import { runCli } from './template-helpers.js';

const state = { workdir: '', target: '' };

beforeEach(() => {
	state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-agreement-'));
	state.target = join(state.workdir, '.editorconfig');
});

afterEach(() => {
	rmSync(state.workdir, { recursive: true, force: true });
});

function runMode(mode, flags = []) {
	return runCli([`--mode=${mode}`, `--path=${state.target}`, ...flags]);
}

const CLEAN = {
	'the built-in file': BUILTIN_BASE_FILE,
	'a language section': `${BUILTIN_BASE_FILE}\n${PYTHON_SECTION}`,
	'comments above the first section': `# ours\n; root = false\n\n${BUILTIN_BASE_FILE}`,
};

const DRIFTED = {
	'a duplicated language section': [`${BUILTIN_BASE_FILE}\n${PYTHON_SECTION}\n${PYTHON_SECTION}`, /❌ \[\*\.py\] declared more than once/u],
	'a duplicated base section': [`${BUILTIN_BASE_FILE}\n[*]\n${BUILTIN_BASE_BODY}`, /❌ \[\*\] declared more than once/u],
	'a setting above the first section': [BUILTIN_BASE_FILE.replace('root = true', 'root = true\ncharset = latin1'), /❌ line 2: 'charset = latin1' setting outside any section/u],
	'two root lines': [`root = false\n${BUILTIN_BASE_FILE}`, /❌ root declared more than once/u],
	'a wrong value': [BUILTIN_BASE_FILE.replace('indent_size = 4', 'indent_size = 3'), /❌ \[\*\] section body does not match/u],
	'a missing root': [BUILTIN_BASE_FILE.replace('root = true', ''), /missing 'root = true'/u],
	'an invalid line': [`${BUILTIN_BASE_FILE}[unclosed\n`, /invalid line/u],
};

describe('check and fix agree', () => {
	for (const [name, content] of Object.entries(CLEAN)) {
		it(`accept ${name}`, () => {
			writeFileSync(state.target, content, 'utf8');
			const checked = runMode('check');
			assert.equal(checked.status, 0, checked.stdout);
			assert.match(runMode('fix').stdout, /Nothing to fix/u);
		});
	}

	for (const [name, [content, message]] of Object.entries(DRIFTED)) {
		it(`report ${name}, and the fixed file passes`, () => {
			writeFileSync(state.target, content, 'utf8');
			const checked = runMode('check');
			assert.equal(checked.status, 1, checked.stdout);
			assert.match(checked.stdout, message);
			assert.doesNotMatch(runMode('fix', ['--overwrite']).stdout, /Nothing to fix/u);
			assert.equal(runMode('check').status, 0);
			assert.match(runMode('fix').stdout, /Nothing to fix/u);
		});
	}
});
