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

const OVERRIDES_FAILED = Symbol('overrides-failed');
const PRESET_FAILED = Symbol('preset-failed');
const SINGLE_MODE_FLAGS = [
	{ name: 'recursive', label: '--recursive (-r)', mode: 'check' },
	{ name: 'strict', label: '--strict (-s)', mode: 'check' },
	{ name: 'json', label: '--json', mode: 'check' },
	{ name: 'dryRun', label: '--dry-run', mode: 'write' },
];

function resolvePresetName(presetValue) {
	if (typeof presetValue !== 'string') {
		return DEFAULT_PRESET;
	}
	const name = presetValue.trim().toLowerCase();
	try {
		resolvePreset(name);
		return name;
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
		return PRESET_FAILED;
	}
}

async function resolveOverrides(templateValue) {
	if (typeof templateValue !== 'string') {
		return EMPTY_OVERRIDES;
	}
	try {
		return await loadCustomTemplate(templateValue);
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
		return OVERRIDES_FAILED;
	}
}

function withPreset(overrides, preset) {
	return {
		bodies: overrides.bodies,
		rawSections: overrides.rawSections,
		hasRoot: overrides.hasRoot,
		preset,
	};
}

function resolveCheckPath(values) {
	if (typeof values.path === 'string') {
		return values.path;
	}
	if (values.recursive) {
		return process.cwd();
	}
	return '.editorconfig';
}

function dispatchCheck({ path, languages, strict, overrides, recursive, json }) {
	let filter = languages;
	if (filter === NOT_PROVIDED) {
		filter = NO_LANGUAGE_FILTER;
	}
	try {
		if (recursive) {
			runCheckRecursive({ startDir: path, parsedLanguages: filter, strict, overrides, json });
			return;
		}
		runCheck({ path, parsedLanguages: filter, strict, overrides, json });
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
	}
}

function rejectUnsupportedFlags(mode, values) {
	const used = SINGLE_MODE_FLAGS.find((flag) => flag.mode !== mode && values[flag.name]);
	if (!used) {
		return false;
	}
	logger.error(`${used.label} is only supported with --mode=${used.mode}`);
	process.exitCode = 1;
	return true;
}

function handleCheck({ path, dryRun, languages, strict, overrides, recursive, json }) {
	if (rejectUnsupportedFlags('check', { dryRun })) {
		return;
	}
	dispatchCheck({ path, languages, strict, overrides, recursive, json });
}

async function dispatchWrite({ path, overwrite, dryRun, languages, overrides }) {
	try {
		await runWrite({ path, overwrite, dryRun, parsedLanguages: languages, overrides });
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
	}
}

async function handleWrite({ path, overwrite, dryRun, languages, strict, overrides, recursive, json }) {
	if (rejectUnsupportedFlags('write', { recursive, strict, json })) {
		return;
	}
	await dispatchWrite({ path, overwrite, dryRun, languages, overrides });
}

async function dispatchInit({ path, overwrite, languages, overrides }) {
	try {
		await runInit({ path, overwrite, parsedLanguages: languages, overrides });
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
	}
}

async function handleInit({ path, overwrite, dryRun, languages, strict, overrides, recursive, json }) {
	if (rejectUnsupportedFlags('init', { recursive, strict, json, dryRun })) {
		return;
	}
	await dispatchInit({ path, overwrite, languages, overrides });
}

async function dispatchFix({ path, overwrite, languages, overrides }) {
	try {
		await runFixCommand({ path, overwrite, parsedLanguages: languages, overrides });
	}
	catch (error) {
		logger.error(error.message);
		process.exitCode = 1;
	}
}

async function handleFix({ path, overwrite, dryRun, languages, strict, overrides, recursive, json }) {
	if (rejectUnsupportedFlags('fix', { recursive, strict, json, dryRun })) {
		return;
	}
	await dispatchFix({ path, overwrite, languages, overrides });
}

function reportInvalidCommand() {
	logger.error('invalid command');
	process.exitCode = 1;
}

function rejectInitTemplate({ mode, template }) {
	if (mode !== 'init' || typeof template !== 'string') {
		return false;
	}
	logger.error('--template is not supported with --mode=init');
	process.exitCode = 1;
	return true;
}

function runCommand({ mode, path, overwrite, dryRun, languages, strict, overrides, recursive, json }) {
	if (mode === 'write') {
		return handleWrite({ path, overwrite, dryRun, languages, strict, overrides, recursive, json });
	}
	if (mode === 'init') {
		return handleInit({ path, overwrite, dryRun, languages, strict, overrides, recursive, json });
	}
	if (mode === 'check') {
		return handleCheck({ path, dryRun, languages, strict, overrides, recursive, json });
	}
	if (mode === 'fix') {
		return handleFix({ path, overwrite, dryRun, languages, strict, overrides, recursive, json });
	}
	reportInvalidCommand();
}

// An empty value usually comes from an unset shell variable: falling back to the default could overwrite the wrong file.
function rejectEmptyPath({ path }) {
	if (path !== '') {
		return false;
	}
	logger.error('--path must not be empty');
	process.exitCode = 1;
	return true;
}

export async function dispatchValues(values) {
	if (rejectEmptyPath(values) || rejectInitTemplate(values)) {
		return;
	}
	const preset = resolvePresetName(values.preset);
	if (preset === PRESET_FAILED) {
		return;
	}
	const overrides = await resolveOverrides(values.template);
	if (overrides === OVERRIDES_FAILED) {
		return;
	}
	await runCommand({
		mode: values.mode,
		path: resolveCheckPath(values),
		overwrite: values.overwrite,
		dryRun: Boolean(values['dry-run']),
		languages: parseLanguages(values.languages),
		strict: values.strict,
		overrides: withPreset(overrides, preset),
		recursive: Boolean(values.recursive),
		json: Boolean(values.json),
	});
}
