/**
 * Probe: what `NotesBody.onComposerPaste` leaves behind when an image is
 * refused.
 *
 * The handler creates a note from the composer's trimmed text, clears the
 * composer, then attaches every image; if one attach fails it deletes the note
 * and returns. This replay drives the real Host store with that exact order,
 * using two images the store refuses by design (an SVG, and a PNG above the
 * 8 MiB ceiling), each with text the user had typed, to show whether that text
 * survives anywhere.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachImage, createNote, listNotes, removeNote } from '../../../src/host/notes.js'

const root = await mkdtemp(join(tmpdir(), 'dsh-notes-paste-'))
try {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
  const oversizePng = Buffer.alloc(8 * 1024 * 1024 + 1)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(oversizePng)

  for (const [label, payload] of [['SVG', svg], ['9 MiB PNG', oversizePng]]) {
    const typed = `a thought I do not want to lose (${label})`

    // `onComposerPaste` (src/client/NotesBody.jsx:206-226), line by line:
    const note = (await createNote(root, 'session-a', typed)).value
    // if (text !== '') setComposer('')  -- the composer is empty from here on
    const refused = await attachImage(root, 'session-a', note.id, payload.toString('base64'))
    // if (image === undefined) { await remove(note.id); return }
    await removeNote(root, 'session-a', note.id)

    const left = await listNotes(root, 'session-a')
    console.log(`${label}: attach refused with ${refused.code}; notes left in the session: ${JSON.stringify(left.map((entry) => entry.text))}`)
    if (refused.code === undefined) throw new Error(`expected the store to refuse the ${label}`)
    if (left.length !== 0) throw new Error('expected the half-made note to be gone')
  }
  console.log('in both cases the note holding the typed text is gone, and the composer was cleared')
  console.log('before the attach: the typed text exists nowhere.')
} finally {
  await rm(root, { recursive: true, force: true })
}