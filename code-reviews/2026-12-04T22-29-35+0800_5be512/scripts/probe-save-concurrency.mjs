/**
 * Probe: two writes to one note that overlap.
 *
 * The client does not serialize a note's writes: `useNotes.flush` sends one
 * `save` and only then remembers the next draft, while `remove` sends a
 * `delete` without waiting for a save already on the wire. The Host writes a
 * temporary file and renames it, so the file that survives is the one whose
 * rename lands last, not the one that started last.
 *
 * This script starts the older but larger write first and the newer write
 * second, then reports which text the file ends up holding.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNote, notesDirectory, removeNote, saveNote } from '../../../src/host/notes.js'

const root = await mkdtemp(join(tmpdir(), 'dsh-notes-race-'))

async function textOf(id) {
  return readFile(join(notesDirectory(root, 'session-a'), `${id}.txt`), 'utf8')
}

// 1. save (older, 60 KiB) vs save (newest, short).
const rounds = 20
let stale = 0
for (let round = 0; round < rounds; round += 1) {
  const { value: note } = await createNote(root, 'session-a', 'seed')
  const older = `${String(round).padStart(4, '0')}-old\n${'x'.repeat(60 * 1024)}`
  const newest = `${String(round).padStart(4, '0')}-new`
  const first = saveNote(root, 'session-a', note.id, older)
  const second = saveNote(root, 'session-a', note.id, newest)
  await Promise.all([first, second])
  const final = await textOf(note.id)
  if (final !== newest) {
    stale += 1
    if (stale === 1) console.log(`round ${round}: file kept the older write (${final.slice(0, 8)}…, ${final.length} bytes)`)
  }
}
console.log(`save/save: ${stale}/${rounds} rounds ended with the older text`)

// 2. save (60 KiB) vs delete of the same note.
let resurrected = 0
for (let round = 0; round < rounds; round += 1) {
  const { value: note } = await createNote(root, 'session-a', 'seed')
  const older = `${String(round).padStart(4, '0')}-old\n${'x'.repeat(60 * 1024)}`
  const saving = saveNote(root, 'session-a', note.id, older)
  const deleting = removeNote(root, 'session-a', note.id)
  await Promise.allSettled([saving, deleting])
  const survived = await textOf(note.id).then((text) => text, () => undefined)
  if (survived !== undefined) {
    resurrected += 1
    if (resurrected === 1) console.log(`round ${round}: the deleted note is back (${survived.length} bytes)`)
  }
}
console.log(`save/delete: ${resurrected}/${rounds} rounds left the deleted note on disk`)

await rm(root, { recursive: true, force: true })