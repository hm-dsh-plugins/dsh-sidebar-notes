/**
 * Take the prompt composer's text and images into a new note.
 *
 * The prompt is the only place this content lives: the composer holds the text
 * and the browser files behind its images, so the note is written from there
 * and the prompt lets go of what was taken. Nothing round-trips through the
 * Host twice — an image is read from the same `File` the composer would have
 * sent.
 *
 * Everything is stored before the prompt is cleared. A stash that fails halfway
 * removes its note and leaves the prompt exactly as it was, because losing what
 * someone was writing is worse than making them press again.
 */
import { noteCountChanged } from './note-counts.js'
import { callHost, readImageBase64 } from './notes-api.js'
import { notifyNoteListChanged } from './notes-events.js'

/**
 * Store the prompt's text and images as one note.
 * @param {object} request - what to take and where from.
 * @param {string} request.sessionId - the Session whose notes receive it.
 * @param {string} request.text - the prompt's draft text.
 * @param {readonly string[]} request.attachmentIds - ids of the prompt's attachments.
 * @param {(ids: readonly string[]) => readonly object[]} [request.resolveAttachments]
 *   - resolves those ids to browser attachments; absent when the conversation
 *   service is not mounted.
 * @param {object} request.inputActions - the composer's action face.
 * @returns {Promise<object | undefined>} the created note, or undefined when the
 *   prompt held nothing to take.
 * @throws when the Host refuses a write; nothing has been cleared at that point.
 */
export async function stashPrompt({ sessionId, text, attachmentIds, resolveAttachments, inputActions }) {
  const body = text.trim()
  const images = (resolveAttachments?.(attachmentIds) ?? [])
    .filter((attachment) => attachment.kind === 'image')
  // A prompt that holds neither is not a note: pressing the button then is a
  // no-op rather than an empty note to clean up.
  if (body === '' && images.length === 0) return undefined

  // The prompt as the button saw it. Storing an image takes a moment, and if
  // the draft moved on in that moment the clear would delete what was typed
  // since, so only the prompt actually taken is cleared.
  const taken = inputActions.captureInsertion().draftRev

  const { note } = await callHost('create', { sessionId, text: body })

  try {
    for (const image of images) {
      const data = await readImageBase64(image.file)
      await callHost('attach', { sessionId, id: note.id, data })
    }
  } catch (error) {
    // The prompt still holds all of it; take the half-written note away rather
    // than leaving a partial copy behind.
    await callHost('delete', { sessionId, id: note.id }).catch(() => {})
    throw error
  }

  noteCountChanged(sessionId, 1)
  notifyNoteListChanged(sessionId)

  if (inputActions.captureInsertion().draftRev === taken) {
    inputActions.setDraft('')
    for (const image of images) {
      try {
        inputActions.removeAttachment(image.id)
      } catch {
        // The note already holds the picture. A prompt that keeps a copy of the
        // id is visible to the user, who can drop it there.
      }
    }
  }

  return note
}
