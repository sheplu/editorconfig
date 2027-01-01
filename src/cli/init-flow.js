import {
	composeEditorConfig,
	expectedBodyForLanguage,
	templateSectionText,
} from '../templates/index.js';
import { logger } from '../utils/logger.js';
import { ask, CANCELLED } from './prompt.js';
import { reportCancelled, resolveLanguages, writeTarget } from './write-flow.js';

const OMITTED = Symbol('setting-omitted');
const CHARSETS = 'utf-8, utf-8-bom, latin1, utf-16be, utf-16le';

function sameValueChoices(values) {
	return new Map(values.map((value) => [value, value]));
}

// `choices` maps what the user can type to the value written in the file.
const QUESTIONS = [
	{
		key: 'indent_style',
		name: 'Indentation',
		expected: 'tabs or spaces',
		choices: new Map([['tabs', 'tab'], ['spaces', 'space'], ['tab', 'tab'], ['space', 'space']]),
	},
	{
		key: 'indent_size',
		name: 'Indent size',
		expected: '1-8',
		choices: sameValueChoices(['1', '2', '3', '4', '5', '6', '7', '8']),
	},
	{
		key: 'charset',
		name: 'Charset',
		expected: CHARSETS,
		choices: sameValueChoices(CHARSETS.split(', ')),
	},
];

function labelFor(choices, value) {
	return [...choices.keys()].find((typed) => choices.get(typed) === value);
}

async function askQuestion({ key, name, expected, choices }, defaults) {
	const fallback = defaults.get(key);
	const answer = await ask(`${name}? ${expected} [${labelFor(choices, fallback)}] `);
	if (answer === CANCELLED) {
		return CANCELLED;
	}
	const typed = answer.trim().toLowerCase();
	if (typed === '') {
		return fallback;
	}
	if (!choices.has(typed)) {
		throw new Error(`invalid ${name.toLowerCase()}: '${typed}' (expected ${expected})`);
	}
	return choices.get(typed);
}

async function askQuestions(defaults) {
	const answers = new Map();
	for (const question of QUESTIONS) {
		// eslint-disable-next-line no-await-in-loop
		const answer = await askQuestion(question, defaults);
		if (answer === CANCELLED) {
			return CANCELLED;
		}
		answers.set(question.key, answer);
	}
	return answers;
}

function tabWidth(answers) {
	if (answers.get('indent_style') === 'tab') {
		return answers.get('indent_size');
	}
	return OMITTED;
}

function applySetting(line, settings) {
	const key = line.split('=', 1)[0].trim();
	if (!settings.has(key)) {
		return [line];
	}
	const value = settings.get(key);
	if (value === OMITTED) {
		return [];
	}
	return [`${key} = ${value}`];
}

function applySettings(section, settings) {
	return section.split('\n').flatMap((line) => applySetting(line, settings)).join('\n');
}

// The JavaScript section repeats the base indentation, so it has to follow the answers too.
// The other languages keep their own conventions (YAML needs spaces, Go and Makefiles need tabs).
function customizeTemplates(answers, overrides) {
	const indentation = new Map([
		['indent_style', answers.get('indent_style')],
		['indent_size', answers.get('indent_size')],
		['tab_width', tabWidth(answers)],
	]);
	const baseSettings = new Map([...indentation, ['charset', answers.get('charset')]]);
	return {
		bodies: overrides.bodies,
		rawSections: new Map([
			['base', applySettings(templateSectionText('base', overrides), baseSettings)],
			['javascript', applySettings(templateSectionText('javascript', overrides), indentation)],
		]),
		hasRoot: overrides.hasRoot,
		preset: overrides.preset,
	};
}

function explainTemplate() {
	logger.log([
		'',
		'These settings differ from the built-in defaults, which `check` and `fix` expect.',
		'To use them, save a copy of this file and pass it with --template=<copy>.',
	].join('\n'));
}

async function writeCustomized({ path, overwrite, languages, overrides, customized }) {
	const differs = composeEditorConfig(languages, customized) !== composeEditorConfig(languages, overrides);
	const written = await writeTarget({ path, overwrite, languages, overrides: customized });
	if (written && differs) {
		explainTemplate();
	}
}

async function askEverything(parsedLanguages, overrides) {
	const answers = await askQuestions(expectedBodyForLanguage('base', overrides));
	if (answers === CANCELLED) {
		return CANCELLED;
	}
	const languages = await resolveLanguages(parsedLanguages, process.stdout);
	if (languages === CANCELLED) {
		return CANCELLED;
	}
	return { languages, customized: customizeTemplates(answers, overrides) };
}

export async function runInit({ path, overwrite, parsedLanguages, overrides }) {
	if (!process.stdin.isTTY) {
		throw new Error('--mode=init asks questions, so it needs an interactive terminal. Use --mode=write instead.');
	}
	const choices = await askEverything(parsedLanguages, overrides);
	if (choices === CANCELLED) {
		reportCancelled(path);
		return;
	}
	await writeCustomized({ path, overwrite, overrides, languages: choices.languages, customized: choices.customized });
}
