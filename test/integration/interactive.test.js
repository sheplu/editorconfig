import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runCliInTerminal } from '../helpers/terminal.js';
import { useWorkspace } from '../helpers/workspace.js';

const PREVIOUS = 'previous content';

const { state } = useWorkspace();

function runInteractive(args, reply) {
	return runCliInTerminal(args, { cwd: state.workdir, replies: [['Overwrite?', reply]] });
}

function expectOverwrite(reply) {
	writeFileSync(state.target, PREVIOUS, 'utf8');
	return runInteractive(['--mode=write', `--path=${state.target}`, '--languages='], reply)
		.then(({ exitCode }) => {
			assert.equal(exitCode, 0);
			assert.match(readFileSync(state.target, 'utf8'), /^root = true/u);
		});
}

function expectSkip(reply) {
	writeFileSync(state.target, PREVIOUS, 'utf8');
	return runInteractive(['--mode=write', `--path=${state.target}`, '--languages='], reply)
		.then(({ exitCode, output }) => {
			assert.equal(exitCode, 0);
			assert.match(output, /Skipped/u);
			assert.equal(readFileSync(state.target, 'utf8'), PREVIOUS);
		});
}

describe('write mode interactive prompt — accepts overwrite', () => {
	it('answers "y"', () => expectOverwrite('y\r'));
	it('answers "Y"', () => expectOverwrite('Y\r'));
	it('answers "yes"', () => expectOverwrite('yes\r'));
	it('answers "YES"', () => expectOverwrite('YES\r'));
});

describe('write mode interactive prompt — declines overwrite', () => {
	it('answers "n"', () => expectSkip('n\r'));
	it('answers with a bare Enter', () => expectSkip('\r'));
	it('answers with a non-matching word like "yeah"', () => expectSkip('yeah\r'));
	it('answers with whitespace only', () => expectSkip('   \r'));
});

function expectPromptOutput(reply, check) {
	return runCliInTerminal(['--mode=write', `--path=${state.target}`], {
		cwd: state.workdir,
		replies: [['Languages?', reply]],
	}).then(check);
}

describe('write mode language prompt — listing', () => {
	it('lists every available language in the prompt', () => expectPromptOutput('\r', ({ exitCode, output }) => {
		assert.equal(exitCode, 0);
		const expected = [
			'javascript', 'yaml', 'markdown', 'python', 'go', 'rust',
			'terraform', 'json', 'toml', 'shell', 'makefile', 'dockerfile',
			'html', 'css',
		];
		for (const name of expected) {
			assert.match(output, new RegExp(`\\b${name}\\b`, 'u'), `expected "${name}" in prompt`);
		}
	}));
});

describe('write mode language prompt — selection', () => {
	it('writes base only when the prompt answer is blank', () => expectPromptOutput('\r', ({ exitCode }) => {
		assert.equal(exitCode, 0);
		const content = readFileSync(state.target, 'utf8');
		assert.match(content, /^root = true/u);
		assert.doesNotMatch(content, /\[\*\.md\]/u);
	}));

	it('writes the chosen languages when names are typed', () => expectPromptOutput('js, md\r', ({ exitCode }) => {
		assert.equal(exitCode, 0);
		const content = readFileSync(state.target, 'utf8');
		assert.match(content, /\[\*\.\{js,jsx,ts,tsx,mjs,cjs\}\]/u);
		assert.match(content, /\[\*\.md\]/u);
		assert.doesNotMatch(content, /\[\*\.py\]/u);
	}));

	it('accepts numeric indices in the prompt answer', () => expectPromptOutput('1, 3\r', ({ exitCode }) => {
		assert.equal(exitCode, 0);
		const content = readFileSync(state.target, 'utf8');
		assert.match(content, /\[\*\.\{js,jsx,ts,tsx,mjs,cjs\}\]/u);
		assert.match(content, /\[\*\.md\]/u);
	}));
});

describe('write mode language prompt — EOF and invalid selections', () => {
	it('cancels with exit 1 on Ctrl-D at the language prompt', () => expectPromptOutput('\u0004', ({ exitCode, output }) => {
		assert.equal(exitCode, 1, `expected a clean cancellation, got exit ${exitCode}:\n${output}`);
		assert.match(output, /Cancelled/u);
		assert.equal(existsSync(state.target), false, 'no file may be written on cancellation');
	}));

	it('rejects an out-of-range numeric selection with exit 1', () => expectPromptOutput('99\r', ({ exitCode, output }) => {
		assert.equal(exitCode, 1);
		assert.match(output, /language index out of range: '99'/u);
		assert.equal(existsSync(state.target), false);
	}));

	it('rejects a numeric prefix with trailing garbage with exit 1', () => expectPromptOutput('1garbage\r', ({ exitCode, output }) => {
		assert.equal(exitCode, 1);
		assert.match(output, /unknown language: '1garbage'/u);
		assert.equal(existsSync(state.target), false);
	}));
});

describe('write mode overwrite prompt — EOF', () => {
	it('cancels with exit 1 and leaves the file untouched on Ctrl-D', () => {
		writeFileSync(state.target, PREVIOUS, 'utf8');
		return runInteractive(['--mode=write', `--path=${state.target}`, '--languages='], '\u0004')
			.then(({ exitCode, output }) => {
				assert.equal(exitCode, 1, `expected a clean cancellation, got exit ${exitCode}:\n${output}`);
				assert.match(output, /Cancelled/u);
				assert.equal(readFileSync(state.target, 'utf8'), PREVIOUS);
			});
	});
});

describe('write mode language prompt — Ctrl-C', () => {
	it('cancels with exit 1 and writes nothing', () => expectPromptOutput('\u0003', ({ exitCode, output }) => {
		assert.equal(exitCode, 1, `expected a clean cancellation, got exit ${exitCode}:\n${output}`);
		assert.match(output, /Cancelled/u);
		assert.equal(existsSync(state.target), false);
	}));
});
