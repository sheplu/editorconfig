import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { crossFileIssues } from '../../src/cascade.js';
import { mayOverlap } from '../../src/redundancy.js';
import { parseSections } from '../../src/templates/index.js';

function kindsFor({ root, parents = [], child }) {
	return crossFileIssues({
		rootParsed: parseSections(`root = true\n\n${root}`),
		parents: parents.map((text) => parseSections(text)),
		childParsed: parseSections(child),
		childPath: '/x/.editorconfig',
	}).map(({ kind, header }) => `${kind} ${header}`);
}

const SIZE_4 = '[*]\nindent_size = 4\n';
const SIZE_2 = '[*]\nindent_size = 2\n';
const MARKDOWN_2 = '[*.md]\nindent_size = 2\n';
const MARKDOWN_4 = '[*.md]\nindent_size = 4\n';

describe('redundant — reported when removing the setting changes nothing', () => {
	const cases = {
		'the root sets the same value': { root: SIZE_4, child: SIZE_4 },
		'a parent repeats the same value': { root: SIZE_4, parents: [SIZE_4], child: SIZE_4 },
		'a parent changes the value and a closer one restores it': { root: SIZE_4, parents: [SIZE_2, SIZE_4], child: SIZE_4 },
		'the other section comes before it in the root': { root: `${SIZE_4}\n${MARKDOWN_2}`, child: MARKDOWN_2 },
		'another section sets the same value': { root: `${SIZE_4}\n${MARKDOWN_4}`, child: SIZE_4 },
		'the other section is for other files': { root: `[*.py]\nindent_size = 4\n\n${MARKDOWN_2}`, child: '[*.py]\nindent_size = 4\n' },
	};
	for (const [name, files] of Object.entries(cases)) {
		it(name, () => {
			const [header] = files.child.split('\n', 1);
			assert.deepEqual(kindsFor(files), [`redundant ${header}`]);
		});
	}
});

describe('redundant — not reported when the setting may be needed', () => {
	const cases = {
		'a parent sets another value': { root: SIZE_4, parents: [SIZE_2], child: SIZE_4 },
		'a parent sets another value in an overlapping section': { root: SIZE_4, parents: [MARKDOWN_2], child: SIZE_4 },
		'a later root section also matches': { root: `${SIZE_4}\n${MARKDOWN_2}`, child: SIZE_4 },
		'a pattern that cannot be compared': { root: `${MARKDOWN_2}\n[docs/**]\nindent_size = 8\n`, child: MARKDOWN_2 },
	};
	for (const [name, files] of Object.entries(cases)) {
		it(name, () => {
			assert.deepEqual(kindsFor(files), []);
		});
	}

	it('an earlier section of the same file sets another value', () => {
		const files = { root: `${SIZE_4}\n${MARKDOWN_2}`, child: `[*]\nindent_size = 8\n\n${MARKDOWN_2}` };
		assert.deepEqual(kindsFor(files), ['contradiction [*]']);
	});
});

describe('mayOverlap', () => {
	it('tells plain extension lists apart', () => {
		assert.equal(mayOverlap('[*.py]', '[*.md]'), false);
		assert.equal(mayOverlap('[*.{js,ts}]', '[*.{css,scss}]'), false);
		assert.equal(mayOverlap('[*.{js,ts}]', '[*.ts]'), true);
		assert.equal(mayOverlap('[*.gz]', '[*.tar.gz]'), true);
	});

	it('assumes that other patterns overlap', () => {
		assert.equal(mayOverlap('[*]', '[*.md]'), true);
		assert.equal(mayOverlap('[*.go]', '[{Dockerfile,Dockerfile.*}]'), true);
	});
});
