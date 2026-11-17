/**
 * The wire contract of the notes Host route: its path, its limits, and the
 * shape of a failure.
 *
 * The action travels in the body rather than as a path segment because
 * Connection's Fetch registry is an exact-path table: a registered prefix never
 * sees its sub-paths.
 */

/** The one route this plugin owns on the shared `/api` channel. */
export const ROUTE_PATH = '/api/plugins/dsh-notes'

/** One note above this size is refused rather than truncated. */
export const MAX_NOTE_BYTES = 64 * 1024

/** One image above this size is refused rather than truncated. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024

/** Images one note may carry; the page shows them as one row of thumbnails. */
export const MAX_IMAGES_PER_NOTE = 20

/** Ids one `counts` request may ask about, per kind; the sidebar never has more. */
export const MAX_COUNT_IDS = 200

/** A note identity: creation time in epoch milliseconds, then 8 hex digits. */
export const NOTE_ID = /^\d{13}-[0-9a-f]{8}$/

/** The same identity as a pattern fragment, for file names that embed it. */
export const NOTE_ID_SOURCE = '\\d{13}-[0-9a-f]{8}'

/**
 * Ceiling on a received request body.
 *
 * A transport guard, not the content rule: an image travels as base64 (4/3 of
 * its bytes) inside JSON, and escaping can double a note's text, so the body of
 * a legal request is always larger than the content it carries.
 */
export const MAX_BODY_BYTES = MAX_IMAGE_BYTES * 2 + MAX_NOTE_BYTES * 2 + 64 * 1024

/** Map the logical failure codes this route produces onto HTTP statuses. */
const STATUS_BY_CODE = {
  'bad-request': 400,
  'unknown-session': 404,
  'not-found': 404,
  'too-large': 413,
  'too-many': 413,
  'io-error': 500,
  'unknown-action': 404,
}

/**
 * Answer one route failure.
 * @param {string} code - stable machine code the client branches on.
 * @param {string} message - human-readable explanation.
 * @returns {Response} the JSON response.
 */
export function failure(code, message) {
  return Response.json({ code, message }, { status: STATUS_BY_CODE[code] ?? 500 })
}

/**
 * One short line of failure text from an unknown thrown value.
 * @param {unknown} error - thrown value.
 * @returns {string} a short description.
 */
export function describe(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Read the request body as a validated JSON object.
 * @param {Request} request - incoming request.
 * @param {number} maxBytes - ceiling on the received text.
 * @returns {Promise<{ value?: Record<string, unknown>, code?: string, message?: string }>}
 *   `{ value }`, or `{ code, message }` when the body is unusable.
 */
export async function readJson(request, maxBytes) {
  const overLimit = {
    code: 'too-large',
    message: `That request body is above the ${Math.round(maxBytes / 1024)} KiB transport limit.`,
  }
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > maxBytes) return overLimit
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > maxBytes) return overLimit
  try {
    const value = JSON.parse(text)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return { code: 'bad-request', message: 'Expected a JSON object body.' }
    }
    return { value }
  } catch {
    return { code: 'bad-request', message: 'Expected a JSON object body.' }
  }
}
