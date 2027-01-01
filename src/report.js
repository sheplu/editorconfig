// Turns comparison results into text and JSON. Nothing here prints or sets the exit code.

const STATUSES = {
	match: { glyph: '✅', fails: false, detail: '' },
	mismatch: { glyph: '❌', fails: true, detail: 'section body does not match' },
	missing: { glyph: '❌', fails: true, detail: 'missing' },
	'no-root': { glyph: '❌', fails: true, detail: "missing 'root = true' before sections" },
	'out-of-order': { glyph: '❌', fails: true, detail: "'[*]' must come before language sections (later sections win)" },
	'child-root-forbidden': { glyph: '❌', fails: true, detail: "child file must not declare 'root = true'" },
	invalid: { glyph: '❌', fails: true, detail: 'invalid line (expected comment, [header], or key = value)' },
	stray: { glyph: '❌', fails: true, detail: 'setting outside any section (editors ignore it)' },
	'repeated-root': { glyph: '❌', fails: true, detail: 'declared more than once (the last one wins)' },
	duplicate: { glyph: '❌', fails: true, detail: 'declared more than once (later sections win)' },
	unreadable: { glyph: '❌', fails: true, detail: 'cannot be read (permission denied)' },
	unknown: { glyph: '⚠️ ', fails: false, detail: 'unknown header (not validated)' },
};

export function toJson(payload) {
	// A replacer function would be called for every value, and this is slow on large repos.
	// eslint-disable-next-line unicorn/no-null
	return JSON.stringify(payload, null, 2);
}

function formatLine({ header, status }) {
	const { glyph, detail } = STATUSES[status];
	if (detail) {
		return `  ${glyph} ${header} ${detail}`;
	}
	return `  ${glyph} ${header}`;
}

function reportLines(report) {
	return [...(report.syntaxIssues ?? []), ...report.baseIssues, ...report.results];
}

export function reportIsFailing(report, strict) {
	const failing = reportLines(report).some((entry) => STATUSES[entry.status].fails);
	const hasUnknown = report.results.some((entry) => entry.status === 'unknown');
	return failing || Boolean(strict && hasUnknown);
}

function buildHeading(displayPath, label) {
	if (label) {
		return `Checking ${displayPath} ${label}`;
	}
	return `Checking ${displayPath}`;
}

export function formatReport(displayPath, report, { label } = {}) {
	const lines = reportLines(report).map((line) => formatLine(line));
	return [buildHeading(displayPath, label), '', ...lines, ''].join('\n');
}

export function summarizeReport(report) {
	const lines = reportLines(report);
	const total = lines.length;
	const matched = lines.filter((entry) => entry.status === 'match').length;
	const failed = lines.filter((entry) => STATUSES[entry.status].fails).length;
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

export function formatSummary(report, isFailure) {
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
		detail: STATUSES[status].detail,
	}));
}
