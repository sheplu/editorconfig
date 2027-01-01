import { DEFAULT_PRESET, EMPTY_OVERRIDES, resolvePreset } from '../templates/index.js';
import { logger } from '../utils/logger.js';
import { parseLanguages } from './options.js';

// `load` imports the file that runs the mode: loading only that one makes every command start faster.
// `flags` lists the restricted flags that the mode accepts. Flags without a label below work in every mode.
const MODES = {
	init: { load: () => import('./init-flow.js'), flags: [] },
	write: { load: () => import('./write-flow.js'), flags: ['dry-run', 'template'] },
	check: { load: () => import('./check-flow.js'), flags: ['recursive', 'strict', 'json', 'template'] },
	fix: { load: () => import('./fix-flow.js'), flags: ['template'] },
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

async function loadTemplate(template) {
	if (typeof template !== 'string') {
		return EMPTY_OVERRIDES;
	}
	const { loadCustomTemplate } = await import('../templates/custom-template.js');
	return await loadCustomTemplate(template);
}

async function resolveOverrides(values) {
	const preset = resolvePresetName(values.preset);
	const { bodies, rawSections, hasRoot } = await loadTemplate(values.template);
	return { bodies, rawSections, hasRoot, preset };
}

async function runMode(values) {
	// Before loading the template, which can be a download.
	validate(values);
	const { run } = await MODES[values.mode].load();
	await run({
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
