/**
 * The images a note carries: files under `assets/` beside the notes.
 *
 * A note's text stays the whole `.txt` file. An image is a sibling resource
 * whose name starts with the note's id, so listing one note's images is a
 * prefix match and deleting a note deletes its images by that same prefix. That
 * is also what keeps an older version of this plugin harmless: it reads the
 * text and ignores `assets/`, so no note ever disappears because of an image.
 *
 * The extension is decided by the bytes, never by what the browser claims the
 * file is — the Host later serves this file by its extension through the
 * workspace file route, and that route's Content-Type comes from the name.
 */
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_NOTE, NOTE_ID_SOURCE } from './protocol.js'

/** The directory inside a notes directory that holds images. */
const ASSETS = 'assets'

/** `<note id>-<ordinal>.<extension>`; group 1 is the note id, group 2 the ordinal. */
const IMAGE_NAME = new RegExp(`^(${NOTE_ID_SOURCE})-(\\d{2,4})\\.(png|jpg|webp|gif)$`)

/**
 * Whether the first bytes of a buffer are the given byte sequence.
 * @param {Buffer} bytes - the file.
 * @param {number[]} expected - the signature.
 * @returns {boolean} true when it starts with exactly that.
 */
function startsWith(bytes, expected) {
  if (bytes.byteLength < expected.length) return false
  return expected.every((value, index) => bytes[index] === value)
}

/**
 * Whether a buffer holds the given ASCII text at an offset.
 * @param {Buffer} bytes - the file.
 * @param {number} offset - where the text starts.
 * @param {string} text - the expected text.
 * @returns {boolean} true when it matches exactly.
 */
function ascii(bytes, offset, text) {
  if (bytes.byteLength < offset + text.length) return false
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false
  }
  return true
}

/**
 * The formats this store accepts, in test order.
 *
 * SVG is absent on purpose: it is a document that can carry script, and the
 * Host serves files by their extension. These four are raster images that no
 * browser will execute.
 */
const FORMATS = [
  { extension: 'png', test: (bytes) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extension: 'jpg', test: (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff]) },
  { extension: 'gif', test: (bytes) => ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a') },
  { extension: 'webp', test: (bytes) => ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP') },
]

/**
 * The format of one file, read from its bytes.
 * @param {Buffer} bytes - the file.
 * @returns {{ extension: string } | undefined} the matching format.
 */
function identify(bytes) {
  return FORMATS.find((format) => format.test(bytes))
}

/**
 * One note's image file names, oldest first.
 * @param {string} assets - the images directory of one notes directory.
 * @param {string} noteId - note identity.
 * @returns {Promise<string[]>} the matching names, sorted.
 */
async function imageNames(assets, noteId) {
  let names
  try {
    names = await readdir(assets)
  } catch (error) {
    // The directory appears with the first image.
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return []
    throw error
  }
  const prefix = `${noteId}-`
  return names.filter((name) => IMAGE_NAME.test(name) && name.startsWith(prefix)).sort()
}

/**
 * The next free ordinal for one note's images.
 * @param {string[]} names - the note's existing image names.
 * @returns {number} one past the highest, starting at 1.
 */
function nextOrdinal(names) {
  let highest = 0
  for (const name of names) {
    const match = IMAGE_NAME.exec(name)
    if (match !== null) highest = Math.max(highest, Number(match[2]))
  }
  return highest + 1
}

/**
 * Every image in one notes directory, grouped by the note that owns it.
 * @param {string} directory - one Session's notes directory.
 * @returns {Promise<Map<string, Array<{ name: string, path: string }>>>} images per note id.
 */
export async function listImages(directory) {
  let entries
  try {
    // `withFileTypes` answers "is this a file" without a second call per name.
    entries = await readdir(join(directory, ASSETS), { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return new Map()
    throw error
  }

  const assets = join(directory, ASSETS)
  const byNote = new Map()
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isFile()) continue
    const match = IMAGE_NAME.exec(entry.name)
    if (match === null) continue
    const images = byNote.get(match[1]) ?? []
    images.push({ name: entry.name, path: join(assets, entry.name) })
    byNote.set(match[1], images)
  }
  return byNote
}

/**
 * Store one image for one note.
 * @param {string} directory - one Session's notes directory.
 * @param {string} noteId - note identity; also the file name's prefix.
 * @param {unknown} data - base64 text of the image.
 * @returns {Promise<{ value?: { name: string, path: string }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function addImage(directory, noteId, data) {
  if (typeof data !== 'string' || data.length === 0) {
    return { code: 'bad-request', message: 'An image arrives as base64 text.' }
  }
  const bytes = Buffer.from(data, 'base64')
  if (bytes.byteLength === 0) {
    return { code: 'bad-request', message: 'That image decoded to no bytes.' }
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    const mebibytes = Math.round((bytes.byteLength / (1024 * 1024)) * 10) / 10
    return {
      code: 'too-large',
      message: `That image is ${mebibytes} MiB; the limit is ${MAX_IMAGE_BYTES / (1024 * 1024)} MiB.`,
    }
  }

  const format = identify(bytes)
  if (format === undefined) {
    return { code: 'bad-request', message: 'Only PNG, JPEG, WebP and GIF images are accepted.' }
  }

  const assets = join(directory, ASSETS)
  await mkdir(assets, { recursive: true })
  const existing = await imageNames(assets, noteId)
  if (existing.length >= MAX_IMAGES_PER_NOTE) {
    return { code: 'too-many', message: `A note holds at most ${MAX_IMAGES_PER_NOTE} images.` }
  }

  let ordinal = nextOrdinal(existing)
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const name = `${noteId}-${String(ordinal).padStart(2, '0')}.${format.extension}`
    try {
      // `wx` fails instead of overwriting: a paste that landed on this ordinal
      // first keeps its image, and this one moves to the next number.
      await writeFile(join(assets, name), bytes, { flag: 'wx' })
      return { value: { name, path: join(assets, name) } }
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      ordinal += 1
    }
  }
  return { code: 'io-error', message: 'Could not allocate an image file name.' }
}

/**
 * Remove one image of one note.
 * @param {string} directory - one Session's notes directory.
 * @param {string} noteId - note identity.
 * @param {unknown} name - image file name, as the page received it.
 * @returns {Promise<{ value?: { name: string }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function removeImage(directory, noteId, name) {
  if (typeof name !== 'string') {
    return { code: 'bad-request', message: 'name must be an image file name.' }
  }
  // The name has to be a note's image, and this note's: the page only ever
  // receives names it was given, so anything else is a request to leave the
  // directory rather than a stale tab.
  const match = IMAGE_NAME.exec(name)
  if (match === null || match[1] !== noteId) {
    return { code: 'bad-request', message: 'That is not an image of this note.' }
  }
  try {
    await rm(join(directory, ASSETS, name))
  } catch (error) {
    if (error?.code === 'ENOENT') return { code: 'not-found', message: 'That image is already gone.' }
    throw error
  }
  return { value: { name } }
}

/**
 * Remove every image of one note.
 *
 * Called after the note's own file is gone. A removal that fails leaves a file
 * the page can no longer reach — the name is keyed by a note id that no longer
 * lists — so it is cleanup that did not happen, not an error to report against
 * a delete that succeeded.
 * @param {string} directory - one Session's notes directory.
 * @param {string} noteId - note identity.
 * @returns {Promise<void>} resolves once every reachable image is gone.
 */
export async function removeImages(directory, noteId) {
  const assets = join(directory, ASSETS)
  for (const name of await imageNames(assets, noteId)) {
    await rm(join(assets, name), { force: true }).catch(() => {})
  }
}
