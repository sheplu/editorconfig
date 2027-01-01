import { readFileSync } from 'node:fs';

const MISSING_CODES = new Set(['ENOENT', 'ENOTDIR']);

// Checking for the file first would also report an unreadable one as missing.
export function readTextFile(path, missingMessage) {
	try {
		return readFileSync(path, 'utf8');
	}
	catch (error) {
		if (MISSING_CODES.has(error.code)) {
			throw new Error(missingMessage, { cause: error });
		}
		throw error;
	}
}
