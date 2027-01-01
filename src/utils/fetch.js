import { parseRedirectLocation } from './url.js';

const TIMEOUT_MS = 10_000;
const MS_PER_SECOND = 1000;
const MAX_BYTES = 1_048_576;
const MAX_REDIRECTS = 5;
const HTTP_REDIRECT_MIN = 300;
const HTTP_REDIRECT_MAX = 400;

export function isRedirect(status) {
	return status >= HTTP_REDIRECT_MIN && status < HTTP_REDIRECT_MAX;
}

export function rejectOversized(url) {
	throw new Error(`template body for '${url}' exceeds 1 MB limit`);
}

export function checkContentLength(response, url) {
	const header = response.headers.get('content-length');
	if (header === null) {
		return;
	}
	const bytes = Number(header);
	if (Number.isFinite(bytes) && bytes > MAX_BYTES) {
		rejectOversized(url);
	}
}

export function decodeChunks(chunks) {
	return new TextDecoder('utf-8').decode(Buffer.concat(chunks));
}

export function appendChunk({ state, value, reader, url }) {
	state.total += value.byteLength;
	if (state.total > MAX_BYTES) {
		// Swallow any cancel() rejection — we are about to throw.
		reader.cancel().catch(() => {
			// A cancel() rejection may occur while aborting an oversized body; the error is irrelevant here.
		});
		rejectOversized(url);
	}
	state.chunks.push(value);
}

export async function consumeStream(reader, url) {
	const state = { chunks: [], total: 0 };
	for (;;) {
		// eslint-disable-next-line no-await-in-loop
		const { value, done } = await reader.read();
		if (done) {
			return decodeChunks(state.chunks);
		}
		appendChunk({ state, value, reader, url });
	}
}

export function discardBody(response) {
	if (!response.body) {
		return;
	}
	// Swallow any cancel() rejection — the response is already being discarded.
	response.body.cancel().catch(() => {
		// A rejected cancel() carries no information the caller can act on.
	});
}

export async function readBoundedBody(response, url) {
	if (!response.body) {
		throw new Error(`failed to fetch '${url}': response has no body`);
	}
	try {
		checkContentLength(response, url);
	}
	catch (error) {
		discardBody(response);
		throw error;
	}
	return await consumeStream(response.body.getReader(), url);
}

export function resolveRedirect(response, currentUrl) {
	// The redirect body is never read; cancel it so the socket is released.
	discardBody(response);
	const location = response.headers.get('location');
	return parseRedirectLocation(location, currentUrl);
}

export async function performFetch(initialUrl, signal) {
	let url = initialUrl;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
		// eslint-disable-next-line no-await-in-loop
		const response = await fetch(url, { signal, redirect: 'manual' });
		if (response.ok) {
			return readBoundedBody(response, url);
		}
		if (!isRedirect(response.status)) {
			discardBody(response);
			throw new Error(`failed to fetch '${url}': HTTP ${response.status}`);
		}
		url = resolveRedirect(response, url);
	}
	throw new Error(`failed to fetch '${initialUrl}': too many redirects (max ${MAX_REDIRECTS})`);
}

// Node only says 'fetch failed' and keeps the real reason in `cause`. When several addresses fail, `cause` has a code but no message.
function describeReason({ message, cause }) {
	if (!cause) {
		return message;
	}
	return `${message} (${cause.message || cause.code || cause})`;
}

export function describeFetchError(url, error) {
	if (error.name === 'AbortError') {
		return new Error(`failed to fetch '${url}': request timed out after ${TIMEOUT_MS / MS_PER_SECOND}s`);
	}
	if (/^failed to fetch |^template body /u.test(error.message)) {
		return error;
	}
	return new Error(`failed to fetch '${url}': ${describeReason(error)}`);
}

export async function fetchTemplate(url) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	try {
		return await performFetch(url, controller.signal);
	}
	catch (error) {
		throw describeFetchError(url, error);
	}
	finally {
		clearTimeout(timer);
		// Abort after settling: idempotent, and it tears down any response body an error path left open.
		controller.abort();
	}
}
