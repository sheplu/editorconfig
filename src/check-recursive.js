import { existsSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { discoverEditorConfigs } from './discover.js';
import { classify, crossFileIssues, parentConfigs } from './cascade.js';
import { DEFAULT_PRESET, EMPTY_OVERRIDES, parseSections, resolveLanguageNames } from './templates/index.js';
import {
	formatReport,
	jsonSummary,
	reportIsFailing,
	reportToSections,
	toJson,
} from './report.js';
import { compareEditorConfigForRole, NO_LANGUAGE_FILTER } from './compare.js';
import { isPermissionError } from './utils/errors.js';
import { logger } from './utils/logger.js';
import { directoryNoun, formatGlobalSummary } from './recursive-summary.js';

function resolveStartDir(rawPath) {
	const abs = resolve(rawPath);
	if (!existsSync(abs)) {
		throw new Error(`'${rawPath}' does not exist`);
	}
	const stats = statSync(abs);
	if (stats.isDirectory()) {
		return abs;
	}
	const dir = dirname(abs);
	logger.warn(`--recursive expects a directory; using '${dir}' instead of '${rawPath}'.`);
	return dir;
}

// The walk only returns paths below startDir, so the prefix can be cut off. This runs for every warning.
function displayPath(absPath, startDir) {
	if (startDir.endsWith(sep)) {
		return absPath.slice(startDir.length);
	}
	return absPath.slice(startDir.length + sep.length);
}

function formatChildRoot(where) {
	return `  ❌ ${where} declares 'root = true' (forbidden in child)`;
}

function formatRedundant(issue, where) {
	return `  ⚠️  ${where} ${issue.header} ${issue.key} = ${issue.value} (redundant — same as root)`;
}

function formatContradiction(issue, where) {
	return `  ⚠️  ${where} ${issue.header} ${issue.key} = ${issue.childValue} (contradicts root ${issue.header} ${issue.key} = ${issue.rootValue})`;
}

function formatCrossFileIssue(issue, startDir) {
	const where = displayPath(issue.file, startDir);
	if (issue.kind === 'child-root') {
		return formatChildRoot(where);
	}
	if (issue.kind === 'redundant') {
		return formatRedundant(issue, where);
	}
	return formatContradiction(issue, where);
}

// One unreadable file must not hide the results of all the others.
function buildReport(options) {
	try {
		return compareEditorConfigForRole(options);
	}
	catch (error) {
		if (!isPermissionError(error)) {
			throw error;
		}
		return {
			baseIssues: [{ header: '.editorconfig', status: 'unreadable' }],
			syntaxIssues: [],
			results: [],
			parsed: parseSections(''),
		};
	}
}

function buildEntry({ path, role, parsedLanguages, overrides }) {
	return { path, role, report: buildReport({ path, parsedLanguages, overrides, role }) };
}

function buildFileEntries(tree, parsedLanguages, overrides) {
	const entries = [buildEntry({ path: tree.root, role: 'root', parsedLanguages, overrides })];
	for (const child of tree.children) {
		entries.push(buildEntry({
			path: child,
			role: 'child',
			parsedLanguages: NO_LANGUAGE_FILTER,
			overrides,
		}));
	}
	return entries;
}

function collectCrossIssues(rootEntry, childEntries) {
	const rootDir = dirname(rootEntry.path);
	const parsedByDir = new Map(childEntries.map(({ path, report }) => [dirname(path), report.parsed]));
	return childEntries.flatMap((child) => crossFileIssues({
		rootParsed: rootEntry.report.parsed,
		parents: parentConfigs(parsedByDir, child.path, rootDir),
		childParsed: child.report.parsed,
		childPath: child.path,
	}));
}

function printFileBlock(entry, startDir) {
	const label = `[${entry.role}]`;
	logger.log(formatReport(displayPath(entry.path, startDir), entry.report, { label }));
}

function printCrossFileBlock(issues, startDir) {
	if (issues.length === 0) {
		return;
	}
	const lines = issues.map((issue) => formatCrossFileIssue(issue, startDir));
	logger.log(['Cross-file warnings', '', ...lines, ''].join('\n'));
}

function processTree({ tree, parsedLanguages, overrides, startDir, json }) {
	const entries = buildFileEntries(tree, parsedLanguages, overrides);
	const [rootEntry, ...childEntries] = entries;
	const crossIssues = collectCrossIssues(rootEntry, childEntries);
	if (!json) {
		for (const entry of entries) {
			printFileBlock(entry, startDir);
		}
	}
	return { entries, crossIssues };
}

function gatherAll({ trees, parsedLanguages, overrides, startDir, json }) {
	const results = trees.map((tree) => processTree({ tree, parsedLanguages, overrides, startDir, json }));
	// Not push(...items): a large repo would exceed the limit on call arguments.
	return {
		allEntries: results.flatMap(({ entries }) => entries),
		allCrossIssues: results.flatMap(({ crossIssues }) => crossIssues),
	};
}

function reportAndExit({ allEntries, allCrossIssues, strict, startDir, skippedDirs }) {
	printCrossFileBlock(allCrossIssues, startDir);
	const summary = formatGlobalSummary({ entries: allEntries, crossIssues: allCrossIssues, strict, skippedDirs });
	logger.log(summary.line);
	if (summary.failed) {
		process.exitCode = 1;
	}
}

function jsonFileEntry(entry, startDir, strict) {
	return {
		path: displayPath(entry.path, startDir),
		role: entry.role,
		failed: reportIsFailing(entry.report, strict),
		summary: jsonSummary(entry.report, strict),
		sections: reportToSections(entry.report),
	};
}

function jsonCrossIssue(issue, startDir) {
	const copy = {};
	for (const [key, value] of Object.entries(issue)) {
		copy[key] = value;
	}
	copy.file = displayPath(issue.file, startDir);
	return copy;
}

function buildRecursiveJson({ allEntries, allCrossIssues, strict, startDir, preset, skippedDirs }) {
	const summary = formatGlobalSummary({ entries: allEntries, crossIssues: allCrossIssues, strict, skippedDirs });
	return {
		mode: 'check',
		recursive: true,
		startDir,
		preset,
		ok: !summary.failed,
		files: allEntries.map((entry) => jsonFileEntry(entry, startDir, strict)),
		crossFileIssues: allCrossIssues.map((issue) => jsonCrossIssue(issue, startDir)),
		skippedDirs: skippedDirs.map((dir) => displayPath(dir, startDir)),
	};
}

function reportRecursiveJson(payload) {
	const json = buildRecursiveJson(payload);
	logger.log(toJson(json));
	if (!json.ok) {
		process.exitCode = 1;
	}
}

function emitEmptyRecursiveJson({ startDir, preset, skippedDirs }) {
	logger.log(toJson({
		mode: 'check',
		recursive: true,
		startDir,
		preset,
		ok: true,
		files: [],
		crossFileIssues: [],
		skippedDirs: skippedDirs.map((dir) => displayPath(dir, startDir)),
	}));
}

function reportEmpty({ startDir, json, preset, skippedDirs }) {
	if (json) {
		emitEmptyRecursiveJson({ startDir, preset, skippedDirs });
		return;
	}
	logger.log(`No .editorconfig files found under ${startDir}`);
	if (skippedDirs.length > 0) {
		logger.log(`${skippedDirs.length} unreadable ${directoryNoun(skippedDirs.length)} skipped`);
	}
}

function runWalk({ startDir, paths, skippedDirs, parsedLanguages, strict, overrides, json, preset }) {
	const { allEntries, allCrossIssues } = gatherAll({
		trees: classify(paths),
		parsedLanguages,
		overrides,
		startDir,
		json,
	});
	if (json) {
		reportRecursiveJson({ allEntries, allCrossIssues, strict, startDir, preset, skippedDirs });
		return;
	}
	reportAndExit({ allEntries, allCrossIssues, strict, startDir, skippedDirs });
}

export function runCheckRecursive({ startDir: rawStart, parsedLanguages = NO_LANGUAGE_FILTER, strict, overrides = EMPTY_OVERRIDES, json }) {
	if (parsedLanguages !== NO_LANGUAGE_FILTER) {
		// Validate the filter up front: an empty scan must not hide a typo (R22).
		resolveLanguageNames(parsedLanguages);
	}
	const startDir = resolveStartDir(rawStart);
	const preset = overrides.preset ?? DEFAULT_PRESET;
	const { paths, skippedDirs } = discoverEditorConfigs(startDir);
	if (paths.length === 0) {
		reportEmpty({ startDir, json, preset, skippedDirs });
		return;
	}
	runWalk({ startDir, paths, skippedDirs, parsedLanguages, strict, overrides, json, preset });
}
