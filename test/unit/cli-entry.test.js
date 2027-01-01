import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { isCliInvocation } from '../../index.js';
import { cliEntry, useWorkspace } from '../helpers/workspace.js';

const SKIP_SYMLINK = process.platform === 'win32';

const { state } = useWorkspace();
const original = { argv: [...process.argv] };

afterEach(() => {
	process.argv = [...original.argv];
});

describe('isCliInvocation', () => {
	it('returns true when argv[1] is the entry module itself', () => {
		process.argv[1] = cliEntry;
		assert.equal(isCliInvocation(), true);
	});

	it('returns true when argv[1] is a symlink to the entry module (npm bin shim)', { skip: SKIP_SYMLINK }, () => {
		const link = join(state.workdir, 'editorconfig-link');
		symlinkSync(cliEntry, link);
		process.argv[1] = link;
		assert.equal(isCliInvocation(), true);
	});

	it('returns false when argv[1] is an unrelated existing file', () => {
		process.argv[1] = import.meta.filename;
		assert.equal(isCliInvocation(), false);
	});

	it('returns false when argv[1] does not exist on disk', () => {
		process.argv[1] = join(state.workdir, 'missing.js');
		assert.equal(isCliInvocation(), false);
	});

	it('returns false when argv[1] is absent (embedded import)', () => {
		process.argv = process.argv.slice(0, 1);
		assert.equal(isCliInvocation(), false);
	});
});
