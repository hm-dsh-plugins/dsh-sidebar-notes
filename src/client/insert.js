/**
 * Put a stored note into the prompt: its text at the caret, its images into the
 * composer's attachments.
 *
 * The two halves travel by different roads because the prompt keeps them apart:
 * text is a draft edit (`inputActions.insertText`), while an image is a
 * browser-owned draft attachment the conversation service must mint an id for
 * (`createDrafts`) before the input state can cite it
 * (`inputActions.addAttachments`). Both are needed for "insert the note" to
 * mean what it says.
 *
 * The text goes first and may refuse — a draft that changed under the caller
 * loses the insertion rather than overwriting what was typed. Only then is an
 * image fetched, so a refused insert costs no network round trip.
 *
 * An image that cannot be read back is reported rather than dropped: a note
 * whose pictures all failed would otherwise look inserted and hold nothing.
 */
import { imageUrl } from './notes-api.js'

/**
 * Count images in a sentence.
 * @param {number} count - how many.
 * @returns {string} "1 image" or "2 images".
 */
function images(count) {
  return `${count} ${count === 1 ? 'image' : 'images'}`
}

/**
 * Read one note's images back as browser files.
 *
 * They come from the same authenticated file route the thumbnails use, so an
 * image the page can show is an image the composer can attach. One that cannot
 * be read is counted, not thrown: the rest of the note is still worth inserting.
 * @param {readonly { name: string, path: string }[]} images - the note's images.
 * @returns {Promise<{ files: File[], failed: number }>} what could be read.
 */
export async function noteImagesAsFiles(images) {
  const files = []
  let failed = 0
  for (const image of images) {
    try {
      const response = await fetch(imageUrl(image.path), { credentials: 'same-origin' })
      if (!response.ok) {
        failed += 1
        continue
      }
      const bytes = await response.blob()
      files.push(new File([bytes], image.name, { type: bytes.type || 'application/octet-stream' }))
    } catch {
      failed += 1
    }
  }
  return { files, failed }
}

/**
 * Insert one note into the prompt.
 * @param {object} request - the note and the faces it needs.
 * @param {{ text: string, images: readonly object[] }} request.note - the note.
 * @param {object} request.inputActions - the prompt's action face.
 * @param {string} request.sessionId - the Session the composer belongs to.
 * @param {string} request.draft - the prompt's current text, for the separator.
 * @param {(sessionId: string, files: readonly File[]) => readonly object[]} [request.createDrafts]
 *   - mints draft attachments; absent when the conversation service is not mounted.
 * @param {(drafts: readonly object[]) => void} [request.releaseDrafts]
 *   - gives back drafts the input state refused.
 * @returns {Promise<{ textInserted: boolean, images: number, failed: number, error?: string }>}
 *   what happened; `textInserted` is false when the draft refused the edit.
 */
export async function insertNote({ note, inputActions, sessionId, draft, createDrafts, releaseDrafts }) {
  const caret = inputActions.captureInsertion()
  const at = { start: caret.end, end: caret.end, draftRev: caret.draftRev }
  // The separator depends on the line the caret sits on, not on the far end of
  // the draft: inserting into the middle of a thought must not run into it.
  const before = draft.slice(0, at.start)
  const separator = before === '' || before.endsWith('\n') ? '' : '\n'
  // An image-only note inserts nothing textual; the separator is not written on
  // its own, because a stray blank line is not what the note held.
  const text = note.text === '' ? '' : `${separator}${note.text}`
  if (text !== '' && !inputActions.insertText(text, at)) return { textInserted: false, images: 0, failed: 0 }

  if (note.images.length === 0) return { textInserted: true, images: 0, failed: 0 }
  if (createDrafts === undefined) {
    return { textInserted: true, images: 0, failed: 0, error: 'This profile cannot attach images to the prompt.' }
  }

  const { files, failed } = await noteImagesAsFiles(note.images)
  if (files.length === 0) {
    return {
      textInserted: true,
      images: 0,
      failed,
      error: `${images(failed)} could not be read, so none was attached.`,
    }
  }

  const drafts = createDrafts(sessionId, files)
  if (drafts.length === 0) return { textInserted: true, images: 0, failed, error: 'The prompt refused the images.' }
  if (!inputActions.addAttachments(drafts.map((draft) => draft.id))) {
    releaseDrafts?.(drafts)
    return { textInserted: true, images: 0, failed, error: 'The prompt is busy; the images were not attached.' }
  }
  if (failed > 0) {
    return {
      textInserted: true,
      images: drafts.length,
      failed,
      error: `Only ${note.images.length - failed} of ${images(note.images.length)} could be read; the rest were left out.`,
    }
  }
  return { textInserted: true, images: drafts.length, failed }
}
