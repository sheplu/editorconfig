import { fetchTemplate } from '../utils/fetch.js';
import { readTextFile } from '../utils/read-file.js';
import { isHttpScheme, tryParseUrl } from '../utils/url.js';

export async function readTemplateText(input) {
	if (typeof input !== 'string' || input.trim() === '') {
		throw new Error('--template requires a path or URL to a custom template');
	}
	const url = tryParseUrl(input);
	if (url && isHttpScheme(url)) {
		if (url.protocol !== 'https:') {
			throw new Error(`--template URL must use https (got '${url.protocol.replace(':', '')}')`);
		}
		return await fetchTemplate(url.href);
	}
	return readTextFile(input, `custom template '${input}' does not exist`);
}
