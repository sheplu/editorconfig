import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareEditorConfig, runFix } from '../../index.js';
import { loadCustomTemplate } from '../../src/templates/custom-template.js';
import { readTextFile } from '../../src/utils/read-file.js';
import { BUILTIN_BASE_FILE } from '../fixtures/editorconfig.js';

const SKIP_LOCKED = process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0);

const state = { workdir: '', locked: '', file: '' };

beforeEach(() => {
	state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-read-'));
	state.locked = join(state.workdir, 'locked');
	state.file = join(state.locked, '.editorconfig');
	mkdirSync(state.locked);
	writeFileSync(state.file, BUILTIN_BASE_FILE, 'utf8');
});

afterEach(() => {
	chmodSync(state.locked, 0o755);
	rmSync(state.workdir, { recursive: true, force: true });
});

describe('readTextFile', () => {
	it('returns the content', () => {
		assert.equal(readTextFile(state.file, 'missing'), BUILTIN_BASE_FILE);
	});

	it('uses the given message when the file or its folder is missing', () => {
		for (const path of [join(state.workdir, 'nope'), join(state.workdir, 'nope', 'x'), join(state.file, 'x')]) {
			assert.throws(() => readTextFile(path, 'not here'), { message: 'not here' });
		}
	});
});

describe('a file that cannot be read', () => {
	it('is not reported as missing', { skip: SKIP_LOCKED }, async () => {
		chmodSync(state.locked, 0o000);
		assert.throws(() => compareEditorConfig(state.file), { code: 'EACCES' });
		await assert.rejects(runFix({ path: state.file }), { code: 'EACCES' });
		await assert.rejects(loadCustomTemplate(state.file), { code: 'EACCES' });
	});
});
