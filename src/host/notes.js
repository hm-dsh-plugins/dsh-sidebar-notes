/**
 * The notes store: one plain-text file per note under
 * `.dsh-notes/<sessionId>/` in the session's workspace.
 *
 * A note belongs to one conversation, so the conversation is a directory level
 * rather than a field inside the files: deleting a conversation's notes is
 * deleting one directory, and no file can drift into the wrong conversation.
 *
 * The file name is the note's identity and its creation time:
 * `<epoch-ms>-<8 hex>.txt`. A note's text is the whole file, so the format
 * stays something a text editor can read — that is what "plain txt" means here.
 *
 * An image is not part of that file: it lives in `assets/`, its name prefixed by
 * the note's id (see `images.js`). The text therefore stays readable, and a
 * reader that knows nothing about images still sees the note.
 *
 * Ordering is by creation time, oldest first: a note is appended below the ones
 * already there. The name carries the time, so copying or editing a file never
 * resorts the list the way an mtime would.
 */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { addImage, listImages, removeImage, removeImages } from './images.js'
import { MAX_NOTE_BYTES, NOTE_ID, describe } from './protocol.js'

/** The directory, relative to the session workspace, holding one directory per Session. */
const DIRECTORY = '.dsh-notes'

/** A note file name; group 1 is the creation time in epoch milliseconds. */
const FILE_NAME = /^(\d{13})-[0-9a-f]{8}\.txt$/

/** The only Session id shapes this store turns into a directory name. */
const SESSION_NAME = /^[0-9A-Za-z][0-9A-Za-z._-]*$/

/** Distinguishes same-millisecond writes from this process to one note. */
let temporarySequence = 0

/**
 * One write at a time per note.
 *
 * Save, delete and attach all touch the same note's files, and the Host is the
 * only place every client meets. Two of them running at once can leave a save's
 * rename putting back a file a delete had already removed, or a delete taking
 * away the images of an attach that is still writing. The queue keeps the order
 * the requests arrived in.
 * @type {Map<string, Promise<void>>}
 */
const turns = new Map()

/**
 * Run one note's write after the writes already queued for that note.
 * @param {string} directory - the Session's notes directory.
 * @param {string} id - note identity.
 * @param {() => Promise<any>} run - the write.
 * @returns {Promise<any>} whatever `run` answered.
 */
function inTurn(directory, id, run) {
  const key = `${directory}\u0000${id}`
  const previous = turns.get(key) ?? Promise.resolve()
  const turn = previous.then(run)
  // The queue holds a settled promise, so one failed write cannot poison the
  // writes waiting behind it.
  const tail = turn.then(() => {}, () => {})
  turns.set(key, tail)
  void tail.then(() => { if (turns.get(key) === tail) turns.delete(key) })
  return turn
}

/**
 * Whether one Session id can name a directory in this store.
 *
 * The id reaching here has already been resolved against the Host's own stores,
 * so this is the second lock, not the first: it keeps a path segment a segment
 * whatever the resolution above ever grows into.
 * @param {unknown} sessionId - session identity.
 * @returns {boolean} true when the id is usable as a directory name.
 */
export function isStoreName(sessionId) {
  return typeof sessionId === 'string' && sessionId.length <= 128 && SESSION_NAME.test(sessionId)
}

/**
 * The notes directory of one Session.
 * @param {string} root - canonical workspace root.
 * @param {string} sessionId - validated session identity.
 * @returns {string} absolute directory path.
 */
export function notesDirectory(root, sessionId) {
  return join(root, DIRECTORY, sessionId)
}

/**
 * Stat one path as a regular file.
 * @param {string} path - absolute path.
 * @returns {Promise<import('node:fs').Stats | undefined>} the stat, or undefined
 *   when it is absent or not a regular file.
 */
async function statRegular(path) {
  try {
    const info = await stat(path)
    return info.isFile() ? info : undefined
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return undefined
    throw error
  }
}

/**
 * Every note of one Session, oldest first.
 *
 * An image is listed under the note whose id prefixes its name; a note with no
 * images carries an empty array rather than nothing, so the page never has to
 * tell "no images" from "this version did not look".
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @returns {Promise<Array<{ id: string, text: string, createdAt: number, images: Array<{ name: string, path: string }> }>>} the notes.
 */
export async function listNotes(root, sessionId) {
  const directory = notesDirectory(root, sessionId)
  let names
  try {
    names = await readdir(directory)
  } catch (error) {
    // The directory appears with the first note; a conversation without notes
    // has none.
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return []
    throw error
  }

  // One directory read for every note's images rather than one per note.
  const images = await listImages(directory)
  const notes = []
  for (const name of names) {
    const match = FILE_NAME.exec(name)
    if (match === null) continue
    const path = join(directory, name)
    const info = await statRegular(path)
    if (info === undefined || info.size > MAX_NOTE_BYTES) continue
    const text = await readFile(path, 'utf8')
    const id = name.slice(0, -'.txt'.length)
    notes.push({ id, text, createdAt: Number(match[1]), images: images.get(id) ?? [] })
  }

  notes.sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
  return notes
}

/**
 * How many notes one Session holds.
 *
 * Same admission rules as {@link listNotes} — a name that does not match, or a
 * file that is not a regular text file of a legal size, is not a note — but
 * without reading a single byte of content.
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @returns {Promise<number>} the count, zero for a conversation with no notes.
 */
export async function countNotes(root, sessionId) {
  const directory = notesDirectory(root, sessionId)
  let names
  try {
    names = await readdir(directory)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return 0
    throw error
  }

  let count = 0
  for (const name of names) {
    if (FILE_NAME.exec(name) === null) continue
    const info = await statRegular(join(directory, name))
    if (info === undefined || info.size > MAX_NOTE_BYTES) continue
    count += 1
  }
  return count
}

/**
 * Refuse a note text this store cannot hold.
 * @param {unknown} text - complete note content.
 * @returns {{ code: string, message: string } | undefined} the refusal, if any.
 */
function checkText(text) {
  if (typeof text !== 'string') return { code: 'bad-request', message: 'text must be a string.' }
  const bytes = Buffer.byteLength(text, 'utf8')
  if (bytes > MAX_NOTE_BYTES) {
    return {
      code: 'too-large',
      message: `That note is ${Math.round(bytes / 1024)} KiB; the limit is ${Math.round(MAX_NOTE_BYTES / 1024)} KiB.`,
    }
  }
  return undefined
}

/**
 * Create one note with the text the composer started it with.
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @param {unknown} text - the note's opening text; empty when the caller has none.
 * @returns {Promise<{ value?: { id: string, text: string, createdAt: number, images: Array<never> }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function createNote(root, sessionId, text = '') {
  const refusal = checkText(text)
  if (refusal !== undefined) return refusal

  const createdAt = Date.now()
  const id = `${createdAt}-${randomBytes(4).toString('hex')}`
  const directory = notesDirectory(root, sessionId)
  await mkdir(directory, { recursive: true })
  // `wx` fails instead of overwriting, so a collision can never eat a note.
  await writeFile(join(directory, `${id}.txt`), text, { encoding: 'utf8', flag: 'wx' })
  return { value: { id, text, createdAt, images: [] } }
}

/**
 * Remove one note, and the images that belonged to it.
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @param {unknown} id - note identity.
 * @returns {Promise<{ value?: { id: string }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function removeNote(root, sessionId, id) {
  if (typeof id !== 'string' || !NOTE_ID.test(id)) {
    return { code: 'bad-request', message: 'id must be a note identity.' }
  }
  const directory = notesDirectory(root, sessionId)
  return inTurn(directory, id, () => removeNoteNow(directory, id))
}

/**
 * Remove one note's file and its images, once it is this note's turn.
 * @param {string} directory - the Session's notes directory.
 * @param {string} id - note identity.
 * @returns {Promise<{ value?: { id: string }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
async function removeNoteNow(directory, id) {
  try {
    await rm(join(directory, `${id}.txt`))
  } catch (error) {
    if (error?.code === 'ENOENT') return { code: 'not-found', message: 'That note no longer exists.' }
    throw error
  }
  await removeImages(directory, id)
  return { value: { id } }
}

/**
 * Replace one note's text.
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @param {unknown} id - note identity.
 * @param {unknown} text - complete new content.
 * @returns {Promise<{ value?: { id: string, text: string, createdAt: number }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function saveNote(root, sessionId, id, text) {
  if (typeof id !== 'string' || !NOTE_ID.test(id)) {
    return { code: 'bad-request', message: 'id must be a note identity.' }
  }
  const refusal = checkText(text)
  if (refusal !== undefined) return refusal
  const directory = notesDirectory(root, sessionId)
  return inTurn(directory, id, () => saveNoteNow(directory, id, text))
}

/**
 * Replace one note's text, once it is this note's turn.
 * @param {string} directory - the Session's notes directory.
 * @param {string} id - note identity.
 * @param {string} text - complete new content.
 * @returns {Promise<{ value?: { id: string, text: string, createdAt: number }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
async function saveNoteNow(directory, id, text) {
  const path = join(directory, `${id}.txt`)
  const before = await statRegular(path)
  if (before === undefined) return { code: 'not-found', message: 'That note no longer exists.' }

  // Same-directory temporary file, then a rename: a failed save leaves the note
  // as it was rather than half-written.
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}-${temporarySequence++}`
  try {
    await writeFile(temporary, text, 'utf8')
    await rename(temporary, path)
  } catch (error) {
    // A failed write leaves the same debris as a failed rename, and the name
    // matches no note, so nothing else would ever list or remove it.
    await rm(temporary, { force: true }).catch(() => {})
    return { code: 'io-error', message: describe(error) }
  }
  return { value: { id, text, createdAt: Number(id.slice(0, 13)) } }
}

/**
 * Add one image to an existing note.
 *
 * The note has to exist first: an image is keyed by the note's id, so an image
 * written for an id nobody lists would be a file the page can never reach.
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @param {unknown} id - note identity.
 * @param {unknown} data - base64 text of the image.
 * @returns {Promise<{ value?: { name: string, path: string }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function attachImage(root, sessionId, id, data) {
  if (typeof id !== 'string' || !NOTE_ID.test(id)) {
    return { code: 'bad-request', message: 'id must be a note identity.' }
  }
  const directory = notesDirectory(root, sessionId)
  return inTurn(directory, id, async () => {
    const note = await statRegular(join(directory, `${id}.txt`))
    if (note === undefined) return { code: 'not-found', message: 'That note no longer exists.' }
    return addImage(directory, id, data)
  })
}

/**
 * Remove one image from a note.
 * @param {string} root - workspace root.
 * @param {string} sessionId - session identity.
 * @param {unknown} id - note identity.
 * @param {unknown} name - image file name.
 * @returns {Promise<{ value?: { name: string }, code?: string, message?: string }>}
 *   `{ value }` on success, or `{ code, message }` on refusal.
 */
export async function detachImage(root, sessionId, id, name) {
  if (typeof id !== 'string' || !NOTE_ID.test(id)) {
    return { code: 'bad-request', message: 'id must be a note identity.' }
  }
  const directory = notesDirectory(root, sessionId)
  return inTurn(directory, id, () => removeImage(directory, id, name))
}
