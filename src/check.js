import { statSync } from 'node:fs';
import { DEFAULT_PRESET, EMPTY_OVERRIDES } from './templates/index.js';
import { compareEditorConfig } from './compare.js';
import { logger } from './utils/logger.js';

const STATUS_GLYPH = {
	match: '✅',
	mismatch: '❌',
	missing: '❌',
	'no-root': '❌',
	'out-of-order': '❌',
	'child-root-forbidden': '❌',
	invalid: '❌',
	stray: '❌',
	'repeated-root': '❌',
	duplicate: '❌',
	unreadable: '❌',
	unknown: '⚠️ ',
};

const STATUS_DETAIL = {
	match: '',
	mismatch: 'section body does not match',
	missing: 'missing',
	'no-root': "missing 'root = true' before sections",
	'out-of-order': "'[*]' must come before language sections (later sections win)",
	'child-root-forbidden': "child file must not declare 'root = true'",
	invalid: 'invalid line (expected comment, [header], or key = value)',
	stray: 'setting outside any section (editors ignore it)',
	'repeated-root': 'declared more than once (the last one wins)',
	duplicate: 'declared more than once (later sections win)',
	unreadable: 'cannot be read (permission denied)',
	unknown: 'unknown header (not validated)',
};

const FAILING_STATUSES = new Set([
	'mismatch',
	'missing',
	'no-root',
	'out-of-order',
	'child-root-forbidden',
	'invalid',
	'stray',
	'repeated-root',
	'duplicate',
	'unreadable',
]);

export function printJson(payload) {
	// A replacer function would be called for every value, and this is slow on large repos.
	// eslint-disable-next-line unicorn/no-null
	logger.log(JSON.stringify(payload, null, 2));
}

function formatLine({ header, status }) {
	const glyph = STATUS_GLYPH[status];
	const detail = STATUS_DETAIL[status];
	if (detail) {
		return `  ${glyph} ${header} ${detail}`;
	}
	return `  ${glyph} ${header}`;
}

function reportLines(report) {
	return [...(report.syntaxIssues ?? []), ...report.baseIssues, ...report.results];
}

export function reportIsFailing(report, strict) {
	const failing = reportLines(report).some((entry) => FAILING_STATUSES.has(entry.status));
	const hasUnknown = report.results.some((entry) => entry.status === 'unknown');
	return failing || Boolean(strict && hasUnknown);
}

function buildHeading(displayPath, label) {
	if (label) {
		return `Checking ${displayPath} ${label}`;
	}
	return `Checking ${displayPath}`;
}

export function printReport(displayPath, report, { label } = {}) {
	const lines = reportLines(report).map((line) => formatLine(line));
	logger.log([buildHeading(displayPath, label), '', ...lines, ''].join('\n'));
}

export function summarizeReport(report) {
	const lines = reportLines(report);
	const total = lines.length;
	const matched = lines.filter((entry) => entry.status === 'match').length;
	const failed = lines.filter((entry) => FAILING_STATUSES.has(entry.status)).length;
	const unknown = lines.filter((entry) => entry.status === 'unknown').length;
	return { total, matched, failed, unknown };
}

// With --strict an unknown section fails the check, so it must be counted as failed too.
export function jsonSummary(report, strict) {
	const counts = summarizeReport(report);
	if (strict) {
		counts.failed += counts.unknown;
	}
	return counts;
}

export function pluralize(count, singular) {
	if (count === 1) {
		return singular;
	}
	return `${singular}s`;
}

function formatFailureSummary({ total, failed, unknown }) {
	const reasons = [];
	if (failed > 0) {
		reasons.push(`${failed} of ${total} ${pluralize(total, 'section')} did not match`);
	}
	if (unknown > 0) {
		reasons.push(`${unknown} unknown ${pluralize(unknown, 'header')}`);
	}
	return `❌ FAIL — ${reasons.join('; ')}`;
}

function formatPassSummary({ matched, unknown }) {
	const matchedLabel = `${matched} ${pluralize(matched, 'section')} matched`;
	if (unknown > 0) {
		return `✅ PASS — ${matchedLabel} (${unknown} unknown ${pluralize(unknown, 'header')} ignored)`;
	}
	return `✅ PASS — ${matchedLabel}`;
}

function formatSummary(report, isFailure) {
	const counts = summarizeReport(report);
	if (isFailure) {
		return formatFailureSummary(counts);
	}
	return formatPassSummary(counts);
}

export function reportToSections(report) {
	return reportLines(report).map(({ header, status }) => ({
		header,
		status,
		detail: STATUS_DETAIL[status],
	}));
}

export function buildCheckJson({ path, report, failed, strict, preset = DEFAULT_PRESET }) {
	return {
		mode: 'check',
		path,
		preset,
		ok: !failed,
		summary: jsonSummary(report, strict),
		sections: reportToSections(report),
	};
}

function rejectDirectory(path) {
	const stats = statSync(path, { throwIfNoEntry: false });
	if (stats && stats.isDirectory()) {
		throw new Error(`'${path}' is a directory; did you mean --recursive?`);
	}
}

export function runCheck({ path, parsedLanguages, strict, overrides = EMPTY_OVERRIDES, json }) {
	rejectDirectory(path);
	const report = compareEditorConfig(path, parsedLanguages, overrides);
	const failed = reportIsFailing(report, strict);
	if (json) {
		const preset = overrides.preset ?? DEFAULT_PRESET;
		printJson(buildCheckJson({ path, report, failed, strict, preset }));
	}
	else {
		printReport(path, report);
		logger.log(formatSummary(report, failed));
	}
	if (failed) {
		process.exitCode = 1;
	}
}
