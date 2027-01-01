import { existsSync, readFileSync } from 'node:fs';
import {
	BASE_SECTION_HEADER,
	baseSectionOutOfOrder,
	compareSection,
	EMPTY_OVERRIDES,
	expectedBodyForLanguage,
	headerToLanguage,
	languageToHeader,
	parseSections,
	resolveLanguageNames,
} from './templates/index.js';
import { duplicatedHeaders, strayPreambleLines, supersededRoots } from './structure.js';

export const NO_LANGUAGE_FILTER = Symbol('check-no-language-filter');

function languageForHeader(header) {
	if (header === BASE_SECTION_HEADER) {
		return 'base';
	}
	return headerToLanguage(header);
}

function checkSection(section, overrides, role) {
	const language = languageForHeader(section.header);
	if (!language) {
		return { header: section.header, status: 'unknown' };
	}
	if (role === 'child') {
		return { header: section.header, status: 'match' };
	}
	const expected = expectedBodyForLanguage(language, overrides);
	const { ok } = compareSection(section.body, expected);
	if (ok) {
		return { header: section.header, status: 'match' };
	}
	return { header: section.header, status: 'mismatch' };
}

function buildExpectedHeaders(parsedLanguages) {
	// The base section is owned by buildRootBaseIssues — listing it here too double-reports a missing [*].
	const resolved = resolveLanguageNames(parsedLanguages);
	return resolved.map((name) => languageToHeader(name));
}

function buildResults({ parsedLanguages, parsed, overrides, role }) {
	const results = parsed.sections.map((section) => checkSection(section, overrides, role));
	if (parsedLanguages !== NO_LANGUAGE_FILTER) {
		const present = new Set(parsed.sections.map((section) => section.header));
		const expectedHeaders = buildExpectedHeaders(parsedLanguages);
		for (const header of expectedHeaders) {
			if (!present.has(header)) {
				results.push({ header, status: 'missing' });
			}
		}
	}
	return results;
}

function buildRootBaseIssues(parsed) {
	const issues = [];
	const hasBase = parsed.sections.some((section) => section.header === BASE_SECTION_HEADER);
	if (!hasBase) {
		issues.push({ header: BASE_SECTION_HEADER, status: 'missing' });
		return issues;
	}
	if (!parsed.hasRoot) {
		issues.push({ header: BASE_SECTION_HEADER, status: 'no-root' });
	}
	if (baseSectionOutOfOrder(parsed.sections)) {
		issues.push({ header: BASE_SECTION_HEADER, status: 'out-of-order' });
	}
	return issues;
}

// The same detection drives the fix preview: a root file that passes the check has nothing to fix.
function buildStructureIssues(parsed) {
	const issues = strayPreambleLines(parsed).map(({ line, text }) => ({
		header: `line ${line}: '${text}'`,
		status: 'stray',
	}));
	if (supersededRoots(parsed).length > 0) {
		issues.push({ header: 'root', status: 'repeated-root' });
	}
	for (const header of duplicatedHeaders(parsed.sections)) {
		issues.push({ header, status: 'duplicate' });
	}
	return issues;
}

function buildChildBaseIssues(parsed) {
	if (parsed.hasRoot) {
		return [{ header: BASE_SECTION_HEADER, status: 'child-root-forbidden' }];
	}
	// A child may omit [*], but a [*] declared after language sections still overrides them (later sections win).
	if (baseSectionOutOfOrder(parsed.sections)) {
		return [{ header: BASE_SECTION_HEADER, status: 'out-of-order' }];
	}
	return [];
}

function buildSyntaxIssues(parsed) {
	return parsed.diagnostics.map(({ line, text }) => ({
		header: `line ${line}: '${text}'`,
		status: 'invalid',
	}));
}

function buildBaseIssuesForRole(parsed, role) {
	if (role === 'child') {
		return buildChildBaseIssues(parsed);
	}
	return [...buildRootBaseIssues(parsed), ...buildStructureIssues(parsed)];
}

function effectiveLanguagesForRole(parsedLanguages, role) {
	if (role === 'child') {
		return NO_LANGUAGE_FILTER;
	}
	return parsedLanguages;
}

export function compareEditorConfigForRole({
	path,
	parsedLanguages = NO_LANGUAGE_FILTER,
	overrides = EMPTY_OVERRIDES,
	role = 'root',
}) {
	if (!existsSync(path)) {
		throw new Error(`'${path}' does not exist`);
	}
	const text = readFileSync(path, 'utf8');
	const parsed = parseSections(text);
	const baseIssues = buildBaseIssuesForRole(parsed, role);
	const syntaxIssues = buildSyntaxIssues(parsed);
	const effectiveLanguages = effectiveLanguagesForRole(parsedLanguages, role);
	const results = buildResults({ parsedLanguages: effectiveLanguages, parsed, overrides, role });
	return { baseIssues, syntaxIssues, results, parsed };
}

export function compareEditorConfig(path = '.editorconfig', parsedLanguages = NO_LANGUAGE_FILTER, overrides = EMPTY_OVERRIDES) {
	const { baseIssues, syntaxIssues, results } = compareEditorConfigForRole({
		path,
		parsedLanguages,
		overrides,
		role: 'root',
	});
	return { baseIssues, syntaxIssues, results };
}
