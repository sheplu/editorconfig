import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import fs, {
	chmodSync,
	existsSync,
	lstatSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileAtomic } from '../../src/utils/atomic-write.js';

const SKIP_LOCKED = process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0);
const SKIP_SYMLINK = process.platform === 'win32';

const OCTAL = 8;
const PRIVATE_MODE = 0o600;
const READONLY_DIR_MODE = 0o500;
const WRITABLE_DIR_MODE = 0o700;

const state = { workdir: '', target: '' };

beforeEach(() => {
	state.workdir = mkdtempSync(join(tmpdir(), 'editorconfig-atomic-'));
	state.target = join(state.workdir, '.editorconfig');
});

afterEach(() => {
	chmodSync(state.workdir, WRITABLE_DIR_MODE);
	rmSync(state.workdir, { recursive: true, force: true });
});

describe('writeFileAtomic', () => {
	it('creates a new file with the given content', () => {
		writeFileAtomic(state.target, 'root = true\n');
		assert.equal(readFileSync(state.target, 'utf8'), 'root = true\n');
	});

	it('replaces an existing file', () => {
		writeFileSync(state.target, 'old content\n', 'utf8');
		writeFileAtomic(state.target, 'new content\n');
		assert.equal(readFileSync(state.target, 'utf8'), 'new content\n');
	});

	it('leaves no temp file behind after a successful write', () => {
		writeFileAtomic(state.target, 'root = true\n');
		assert.deepEqual(readdirSync(state.workdir), ['.editorconfig']);
	});

	it('preserves the permissions of the replaced file', { skip: SKIP_LOCKED }, () => {
		writeFileSync(state.target, 'old\n', { encoding: 'utf8', mode: PRIVATE_MODE });
		writeFileAtomic(state.target, 'new\n');
		assert.ok(statSync(state.target).mode.toString(OCTAL).endsWith('600'), 'mode 0600 must be preserved');
	});

	it('writes through a symlink to its target', { skip: SKIP_SYMLINK }, () => {
		const real = join(state.workdir, 'real.editorconfig');
		const link = join(state.workdir, 'link.editorconfig');
		writeFileSync(real, 'old\n', 'utf8');
		symlinkSync(real, link);
		writeFileAtomic(link, 'new\n');
		assert.equal(readFileSync(real, 'utf8'), 'new\n');
		assert.equal(realpathSync(link), realpathSync(real), 'the symlink must stay a symlink');
	});

	it('keeps the original intact and cleans up when the write fails', { skip: SKIP_LOCKED }, () => {
		writeFileSync(state.target, 'original\n', 'utf8');
		chmodSync(state.workdir, READONLY_DIR_MODE);
		assert.throws(() => writeFileAtomic(state.target, 'replacement\n'), /EACCES|EPERM/u);
		chmodSync(state.workdir, WRITABLE_DIR_MODE);
		assert.equal(readFileSync(state.target, 'utf8'), 'original\n');
		assert.deepEqual(readdirSync(state.workdir), ['.editorconfig'], 'no temp file may remain');
	});
});

describe('writeFileAtomic — mode preservation under umask', () => {
	it('restores the original mode even when the umask masks it at creation', { skip: SKIP_LOCKED }, () => {
		writeFileSync(state.target, 'old\n', { encoding: 'utf8', mode: 0o644 });
		const previousUmask = process.umask(0o077);
		try {
			writeFileAtomic(state.target, 'new\n');
		}
		finally {
			process.umask(previousUmask);
		}
		assert.ok(statSync(state.target).mode.toString(OCTAL).endsWith('644'), 'mode 0644 must survive a umask 077 replacement');
	});
});

describe('writeFileAtomic — dangling symlinks', () => {
	it('writes through a dangling symlink instead of replacing it', { skip: SKIP_SYMLINK }, () => {
		const target = join(state.workdir, 'shared.editorconfig');
		const link = join(state.workdir, 'link.editorconfig');
		symlinkSync(target, link);
		writeFileAtomic(link, 'root = true\n');
		assert.equal(readFileSync(target, 'utf8'), 'root = true\n', 'the link target must be created');
		assert.equal(statSync(link).isFile(), true);
		assert.equal(realpathSync(link), realpathSync(target), 'the symlink must survive the write');
	});

	it('follows a chain of dangling relative symlinks like writeFileSync does', { skip: SKIP_SYMLINK }, () => {
		const link = join(state.workdir, 'first.editorconfig');
		const middle = join(state.workdir, 'second.editorconfig');
		symlinkSync('second.editorconfig', link);
		symlinkSync('final.editorconfig', middle);
		writeFileAtomic(link, 'root = true\n');
		assert.equal(readFileSync(join(state.workdir, 'final.editorconfig'), 'utf8'), 'root = true\n');
		assert.equal(realpathSync(link), realpathSync(join(state.workdir, 'final.editorconfig')));
	});

	it('throws ELOOP on a cyclic symlink instead of replacing it', { skip: SKIP_SYMLINK }, () => {
		const first = join(state.workdir, 'cycle-a');
		const second = join(state.workdir, 'cycle-b');
		symlinkSync('cycle-b', first);
		symlinkSync('cycle-a', second);
		assert.throws(() => writeFileAtomic(first, 'root = true\n'), (error) => error.code === 'ELOOP');
		assert.equal(lstatSync(first).isSymbolicLink(), true, 'the symlink must be left untouched');
		assert.equal(lstatSync(second).isSymbolicLink(), true, 'the symlink must be left untouched');
		assert.deepEqual(
			readdirSync(state.workdir).filter((name) => name.startsWith('.cycle-a.tmp')),
			[],
			'no temp file may remain',
		);
	});
});

describe('writeFileAtomic — write-protected target', () => {
	it('refuses to replace a read-only file, like plain writeFileSync', { skip: SKIP_LOCKED }, () => {
		writeFileSync(state.target, 'locked content\n', { encoding: 'utf8', mode: 0o444 });
		assert.throws(() => writeFileAtomic(state.target, 'replacement\n'), /EACCES|EPERM/u);
		chmodSync(state.target, 0o644);
		assert.equal(readFileSync(state.target, 'utf8'), 'locked content\n');
		assert.deepEqual(readdirSync(state.workdir), ['.editorconfig'], 'no temp file may remain');
	});
});

function withoutHardLinks() {
	mock.method(fs, 'linkSync', () => {
		throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
	});
	syncBuiltinESMExports();
}

describe('writeFileAtomic — createOnly', () => {
	afterEach(() => {
		mock.restoreAll();
		syncBuiltinESMExports();
	});

	for (const [name, prepare] of [['with hard links', () => false], ['without hard links', withoutHardLinks]]) {
		it(`creates a missing file ${name}`, () => {
			prepare();
			writeFileAtomic(state.target, 'new\n', { createOnly: true });
			assert.equal(readFileSync(state.target, 'utf8'), 'new\n');
			assert.deepEqual(readdirSync(state.workdir), ['.editorconfig'], 'no temp file may remain');
		});

		it(`never replaces an existing file ${name}`, () => {
			prepare();
			writeFileSync(state.target, 'original\n', 'utf8');
			assert.throws(() => writeFileAtomic(state.target, 'new\n', { createOnly: true }), { code: 'EEXIST' });
			assert.equal(readFileSync(state.target, 'utf8'), 'original\n');
			assert.deepEqual(readdirSync(state.workdir), ['.editorconfig'], 'no temp file may remain');
		});
	}
});

const GENERATED_SUFFIX = `12345-${randomUUID()}`;

describe('writeFileAtomic — stale temp cleanup', () => {
	it('keeps old files that only look like temp files', () => {
		const names = ['backup', '12345', '12345-deadbeef', `${GENERATED_SUFFIX}.bak`, `copy-${GENERATED_SUFFIX}`];
		const old = new Date(Date.now() - 2 * 3_600_000);
		const lookalikes = names.map((name) => join(state.workdir, `..editorconfig.tmp-${name}`));
		for (const path of lookalikes) {
			writeFileSync(path, 'mine\n', 'utf8');
			utimesSync(path, old, old);
		}
		writeFileAtomic(state.target, 'new\n');
		for (const path of lookalikes) {
			assert.equal(existsSync(path), true, `${path} must be kept`);
		}
	});

	it('sweeps a leftover temp file from a previous crashed write', () => {
		writeFileSync(state.target, 'original\n', 'utf8');
		const stale = join(state.workdir, `..editorconfig.tmp-${GENERATED_SUFFIX}`);
		writeFileSync(stale, 'leftover\n', 'utf8');
		const old = new Date(Date.now() - 2 * 3_600_000);
		utimesSync(stale, old, old);
		writeFileAtomic(state.target, 'new\n');
		assert.equal(existsSync(stale), false, 'the stale temp must be swept');
		assert.equal(readFileSync(state.target, 'utf8'), 'new\n');
	});

	it('keeps a fresh temp file that a concurrent writer may still rename', () => {
		writeFileSync(state.target, 'original\n', 'utf8');
		const fresh = join(state.workdir, `..editorconfig.tmp-${GENERATED_SUFFIX}`);
		writeFileSync(fresh, 'in flight\n', 'utf8');
		writeFileAtomic(state.target, 'new\n');
		assert.equal(existsSync(fresh), true, 'a fresh temp file must not be swept');
	});

	it('sweeps stale temps of the same basename but leaves other files alone', () => {
		const stale = join(state.workdir, `..editorconfig.tmp-${GENERATED_SUFFIX}`);
		const other = join(state.workdir, `.otherrc.tmp-${GENERATED_SUFFIX}`);
		writeFileSync(stale, 'leftover\n', 'utf8');
		writeFileSync(other, 'not mine\n', 'utf8');
		const old = new Date(Date.now() - 2 * 3_600_000);
		utimesSync(stale, old, old);
		utimesSync(other, old, old);
		writeFileAtomic(state.target, 'new\n');
		assert.equal(existsSync(stale), false);
		assert.equal(existsSync(other), true, 'temp files of other basenames are untouched');
	});
});
