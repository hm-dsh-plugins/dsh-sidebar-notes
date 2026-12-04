/**
 * The browser end of the notes Host route.
 *
 * One function, because every action is the same request: POST JSON to one
 * exact path, with the action in the body. Keeping the transport here means the
 * page never spells a URL or interprets an HTTP status.
 *
 * An image is the exception in one direction only: it is uploaded through this
 * same route, and read back through the Host's ordinary workspace file route —
 * the one every image in a workspace already goes through. Nothing here serves
 * image bytes.
 */

/** The one Host route this plugin owns; see `src/host/protocol.js`. */
export const ROUTE = 'api/plugins/dsh-notes'

/**
 * Where the page loads one stored image from.
 * @param {string} path - the absolute path the Host returned for that image.
 * @returns {string} the URL, rooted at whatever base this deployment serves at.
 */
export function imageUrl(path) {
  return new URL(`api/file?path=${encodeURIComponent(path)}`, document.baseURI).href
}

/**
 * One browser file as the base64 text the route takes.
 * @param {File} file - the image the user pasted or picked.
 * @returns {Promise<string>} its bytes, base64 encoded, without a data-URL prefix.
 */
export async function readImageBase64(file) {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => { resolve(String(reader.result)) }, { once: true })
    reader.addEventListener('error', () => {
      reject(reader.error ?? new Error('Could not read that image.'))
    }, { once: true })
    reader.readAsDataURL(file)
  })
  const comma = url.indexOf(',')
  if (comma < 0) throw new Error('Could not read that image.')
  return url.slice(comma + 1)
}

/**
 * Call the notes route on the Host.
 * @param {'list' | 'create' | 'save' | 'delete' | 'attach' | 'detach' | 'counts'} action
 *   - which operation to run.
 * @param {Record<string, unknown>} body - the operation's own payload.
 * @param {AbortSignal} [signal] - cancellation.
 * @returns {Promise<any>} the decoded result; a failure rejects with a `code` property.
 */
export async function callHost(action, body, signal) {
  const response = await fetch(new URL(ROUTE, document.baseURI).href, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...body }),
    credentials: 'same-origin',
    signal,
  })
  let payload
  try {
    payload = await response.json()
  } catch {
    throw Object.assign(new Error(`HTTP ${response.status}`), { code: 'bad-response' })
  }
  if (!response.ok) {
    throw Object.assign(new Error(payload?.message ?? `HTTP ${response.status}`), { code: payload?.code ?? 'http-error' })
  }
  return payload
}
