import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runCliInTerminal } from '../helpers/terminal.js';
import { useWorkspace } from '../helpers/workspace.js';

const PREVIOUS = 'previous content';
const CTRL_D = '\u0004';
const ENTER = '\r';
const NEEDS_TEMPLATE = /--template=<copy>/u;

const { runCli, state } = useWorkspace();

function runInit(replies, args = []) {
	return runCliInTerminal(['--mode=init', ...args], { cwd: state.workdir, replies });
}

function answers({ indentation = ENTER, size = ENTER, charset = ENTER, languages = ENTER }) {
	return [['Indentation?', indentation], ['Indent size?', size], ['Charset?', charset], ['Languages?', languages]];
}

function sectionsOf(content) {
	return new Map(content.split(/\n(?=\[)/u).map((block) => [block.split('\n', 1)[0], block]));
}

describe('init — answers', () => {
	it('creates the default file when every answer is Enter', async () => {
		const { exitCode, output } = await runInit(answers({}));
		assert.equal(exitCode, 0, output);
		assert.equal(readFileSync(state.target, 'utf8'), runCli(['--mode=write', '--dry-run']).stdout);
		assert.doesNotMatch(output, NEEDS_TEMPLATE);
		assert.equal(runCli(['--mode=check']).status, 0);
	});

	it('applies the indentation to [*] and JavaScript only', async () => {
		const { exitCode, output } = await runInit(answers({ indentation: 'Spaces\r', size: '2\r', charset: 'latin1\r', languages: 'js,go\r' }));
		assert.equal(exitCode, 0, output);
		const sections = sectionsOf(readFileSync(state.target, 'utf8'));
		for (const header of ['[*]', '[*.{js,jsx,ts,tsx,mjs,cjs}]']) {
			assert.match(sections.get(header), /^indent_style = space\nindent_size = 2$/mu);
			assert.doesNotMatch(sections.get(header), /tab_width/u);
		}
		assert.match(sections.get('[*]'), /^charset = latin1$/mu);
		assert.match(sections.get('[*.go]'), /^indent_style = tab\nindent_size = 4\ntab_width = 4$/mu);
	});

	it('keeps tab_width in line with the indent size for tabs', async () => {
		const { exitCode, output } = await runInit(answers({ size: '8\r' }), ['--preset=minimal']);
		assert.equal(exitCode, 0, output);
		assert.match(readFileSync(state.target, 'utf8'), /^indent_style = tab\nindent_size = 8\ntab_width = 8$/mu);
	});

	it('does not ask for the languages when --languages is passed', async () => {
		const { exitCode, output, unasked } = await runInit(answers({}), ['--languages=md']);
		assert.equal(exitCode, 0, output);
		assert.equal(unasked, 1);
		assert.match(readFileSync(state.target, 'utf8'), /^\[\*\.md\]$/mu);
	});
});

describe('init — check and fix afterwards', () => {
	it('says that they need a template, and they accept a copy of the file', async () => {
		const { output } = await runInit(answers({ indentation: 'spaces\r', languages: 'js\r' }));
		assert.match(output, NEEDS_TEMPLATE);
		assert.equal(runCli(['--mode=check']).status, 1);

		copyFileSync(state.target, join(state.workdir, 'team.editorconfig'));
		const checked = runCli(['--mode=check', '--template=team.editorconfig']);
		assert.equal(checked.status, 0, checked.stdout);
		assert.match(runCli(['--mode=fix', '--template=team.editorconfig']).stdout, /Nothing to fix/u);
	});
});

describe('init — invalid answers and cancellation', () => {
	for (const [name, replies] of Object.entries({
		indentation: { indentation: 'both\r' },
		'indent size': { size: '9\r' },
		charset: { charset: 'ascii\r' },
	})) {
		it(`stops on an invalid ${name}`, async () => {
			const { exitCode, output } = await runInit(answers(replies));
			assert.equal(exitCode, 1);
			assert.match(output, new RegExp(`invalid ${name}: '\\w+' \\(expected `, 'u'));
			assert.equal(existsSync(state.target), false);
		});
	}

	for (const question of ['indentation', 'languages']) {
		it(`writes nothing on Ctrl-D at the ${question} question`, async () => {
			const { exitCode, output } = await runInit(answers({ [question]: CTRL_D }));
			assert.equal(exitCode, 1);
			assert.match(output, /Cancelled/u);
			assert.equal(existsSync(state.target), false);
		});
	}
});

describe('init — existing file', () => {
	it('keeps the file when the overwrite is declined', async () => {
		writeFileSync(state.target, PREVIOUS, 'utf8');
		const { exitCode, output } = await runInit([...answers({ size: '2\r' }), ['Overwrite?', 'n\r']]);
		assert.equal(exitCode, 0, output);
		assert.equal(readFileSync(state.target, 'utf8'), PREVIOUS);
		assert.doesNotMatch(output, NEEDS_TEMPLATE);
	});

	it('replaces the file when the overwrite is confirmed', async () => {
		writeFileSync(state.target, PREVIOUS, 'utf8');
		const { exitCode, output } = await runInit([...answers({ size: '2\r' }), ['Overwrite?', 'y\r']]);
		assert.equal(exitCode, 0, output);
		assert.match(readFileSync(state.target, 'utf8'), /^indent_size = 2$/mu);
		assert.match(output, NEEDS_TEMPLATE);
	});

	it('does not ask with --overwrite', async () => {
		writeFileSync(state.target, PREVIOUS, 'utf8');
		const { exitCode, output } = await runInit(answers({}), ['--overwrite']);
		assert.equal(exitCode, 0, output);
		assert.match(readFileSync(state.target, 'utf8'), /^root = true/u);
	});
});

describe('init — rejected usage', () => {
	it('needs an interactive terminal', () => {
		const result = runCli(['--mode=init']);
		assert.equal(result.status, 1);
		assert.match(result.stderr, /needs an interactive terminal/u);
		assert.equal(existsSync(state.target), false);
	});

	for (const flag of ['--template=missing', '--dry-run', '--strict', '--json', '--recursive']) {
		it(`rejects ${flag}`, () => {
			const result = runCli(['--mode=init', flag]);
			assert.equal(result.status, 1);
			assert.match(result.stderr, /is (?:not|only) supported with --mode=/u);
		});
	}
});
