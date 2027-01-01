import { DEFAULT_PRESET, EMPTY_OVERRIDES, resolvePreset } from '../templates/index.js';
import { loadCustomTemplate } from '../templates/custom-template.js';
import { runCheck } from '../check.js';
import { NO_LANGUAGE_FILTER } from '../compare.js';
import { runCheckRecursive } from '../check-recursive.js';
import { logger } from '../utils/logger.js';
import { NOT_PROVIDED, parseLanguages } from './options.js';
import { runFixCommand } from './fix-flow.js';
import { runInit } from './init-flow.js';
import { runWrite } from './write-flow.js';

function runCheckCommand({ path, parsedLanguages, strict, overrides, recursive, json }) {
	let filter = parsedLanguages;
	if (filter === NOT_PROVIDED) {
		filter = NO_LANGUAGE_FILTER;
	}
	if (recursive) {
		runCheckRecursive({ startDir: path, parsedLanguages: filter, strict, overrides, json });
		return;
	}
	runCheck({ path, parsedLanguages: filter, strict, overrides, json });
}

// `flags` lists the restricted flags that a mode accepts. Flags without a label below work in every mode.
const MODES = {
	init: { run: runInit, flags: [] },
	write: { run: runWrite, flags: ['dry-run', 'template'] },
	check: { run: runCheckCommand, flags: ['recursive', 'strict', 'json', 'template'] },
	fix: { run: runFixCommand, flags: ['template'] },
};

const RESTRICTED_FLAGS = {
	recursive: '--recursive (-r)',
	strict: '--strict (-s)',
	json: '--json',
	'dry-run': '--dry-run',
	template: '--template',
};

function unsupportedFlagMessage(flag, mode) {
	const supporting = Object.keys(MODES).filter((name) => MODES[name].flags.includes(flag));
	if (supporting.length === 1) {
		return `${RESTRICTED_FLAGS[flag]} is only supported with --mode=${supporting[0]}`;
	}
	return `${RESTRICTED_FLAGS[flag]} is not supported with --mode=${mode}`;
}

function validate(values) {
	if (!Object.hasOwn(MODES, values.mode)) {
		throw new Error('invalid command');
	}
	const { flags } = MODES[values.mode];
	const unsupported = Object.keys(RESTRICTED_FLAGS).find((flag) => Object.hasOwn(values, flag) && !flags.includes(flag));
	if (unsupported) {
		throw new Error(unsupportedFlagMessage(unsupported, values.mode));
	}
	// An empty value usually comes from an unset shell variable: falling back to the default could overwrite the wrong file.
	if (values.path === '') {
		throw new Error('--path must not be empty');
	}
}

function resolvePath({ path, recursive }) {
	if (typeof path === 'string') {
		return path;
	}
	if (recursive) {
		return process.cwd();
	}
	return '.editorconfig';
}

function resolvePresetName(value = DEFAULT_PRESET) {
	const name = value.trim().toLowerCase();
	// Throws when the preset does not exist.
	resolvePreset(name);
	return name;
}

function loadTemplate(template) {
	if (typeof template !== 'string') {
		return EMPTY_OVERRIDES;
	}
	return loadCustomTemplate(template);
}

async function resolveOverrides(values) {
	const preset = resolvePresetName(values.preset);
	const { bodies, rawSections, hasRoot } = await loadTemplate(values.template);
	return { bodies, rawSections, hasRoot, preset };
}

async function runMode(values) {
	// Before loading the template, which can be a download.
	validate(values);
	await MODES[values.mode].run({
		path: resolvePath(values),
		overwrite: values.overwrite,
		dryRun: Boolean(values['dry-run']),
		parsedLanguages: parseLanguages(values.languages),
		strict: values.strict,
		overrides: await resolveOverrides(values),
		recursive: Boolean(values.recursive),
		json: Boolean(values.json),
	});
}

export async function dispatchValues(values) {
	try {
		await runMode(values);
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
	}
}
