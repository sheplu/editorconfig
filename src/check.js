import { statSync } from 'node:fs';
import { DEFAULT_PRESET, EMPTY_OVERRIDES } from './templates/index.js';
import { compareEditorConfig } from './compare.js';
import {
	formatReport,
	formatSummary,
	jsonSummary,
	reportIsFailing,
	reportToSections,
	toJson,
} from './report.js';
import { logger } from './utils/logger.js';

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
		logger.log(toJson(buildCheckJson({ path, report, failed, strict, preset })));
	}
	else {
		logger.log(formatReport(path, report));
		logger.log(formatSummary(report, failed));
	}
	if (failed) {
		process.exitCode = 1;
	}
}
