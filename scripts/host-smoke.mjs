/**
 * Runs the Host half against a real temporary directory and a stub context.
 *
 * The browser smoke covers `apply()`; this covers the part that owns the disk:
 * where a note is written, that two conversations stay apart, and that a
 * Workspace's number is its Sessions' numbers added up.
 */
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  attachImage, countNotes, createNote, detachImage, listNotes, notesDirectory, removeNote, saveNote,
} from '../src/host/notes.js'
import { countsBySession, countsByWorkspace } from '../src/host/workspace.js'

/**
 * Assert one value.
 * @param {unknown} actual - what happened.
 * @param {unknown} expected - what should have happened.
 * @param {string} what - the claim being checked.
 */
function is(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

const root = await mkdtemp(join(tmpdir(), 'dsh-notes-'))

// Two conversations in one workspace.
const first = (await createNote(root, 'session-a')).value
const second = (await createNote(root, 'session-b')).value
is(notesDirectory(root, 'session-a'), join(root, '.dsh-notes', 'session-a'), 'a note lives under its own conversation')
is((await listNotes(root, 'session-a')).map((note) => note.id), [first.id], 'a conversation lists only its own notes')
is((await listNotes(root, 'session-b')).map((note) => note.id), [second.id], 'and not the other one\'s')

// A note created from the composer holds its text from the first write.
const fromComposer = await createNote(root, 'session-e', 'typed in the composer')
is(fromComposer.value?.text, 'typed in the composer', 'a note can be created with text')
is((await listNotes(root, 'session-e')).map((note) => note.text), ['typed in the composer'], 'and reads back with it')
is((await createNote(root, 'session-e', 7)).code, 'bad-request', 'a non-string text is refused')

const saved = await saveNote(root, 'session-a', first.id, 'hello')
is(saved.value?.text, 'hello', 'a note saves')
is(await countNotes(root, 'session-a'), 1, 'and counts once')
is(await countNotes(root, 'session-c'), 0, 'a conversation that never wrote a note counts zero')

// A file from the pre-conversation layout is not anyone's note.
await mkdir(notesDirectory(root, 'session-a'), { recursive: true })
await writeFile(join(root, '.dsh-notes', '1794330102905-cfa8c90a.txt'), 'stray')
is(await countNotes(root, 'session-a'), 1, 'a stray file in the shared directory is ignored')

// A note's image is a sibling file, not part of the note's text: the page reads
// it back through the workspace file route, which needs an ordinary file with a
// real extension.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const assets = join(root, '.dsh-notes', 'session-a', 'assets')
const attached = await attachImage(root, 'session-a', first.id, PNG)
is(attached.value?.name, `${first.id}-01.png`, 'the first image is numbered from one')
is(attached.value?.path, join(assets, `${first.id}-01.png`), 'and sits in the note directory\'s assets')
is((await listNotes(root, 'session-a')).find((note) => note.id === first.id)?.images.map((image) => image.name), [`${first.id}-01.png`], 'the note lists it')
is((await listNotes(root, 'session-a')).find((note) => note.id === first.id)?.text, 'hello', 'while the note\'s own file still holds only its text')
is((await listNotes(root, 'session-b')).find((note) => note.id === second.id)?.images, [], 'a note without images carries an empty list')
is((await attachImage(root, 'session-a', first.id, 'bm90IGFuIGltYWdl')).code, 'bad-request', 'bytes that are not an image are refused')
is((await attachImage(root, 'session-a', first.id, 7)).code, 'bad-request', 'a non-string payload is refused')
is((await attachImage(root, 'session-a', '1794330102905-00000000', PNG)).code, 'not-found', 'an image for a note that does not exist is refused')

// Twenty is the ceiling the page draws one row for.
for (let ordinal = 2; ordinal <= 20; ordinal += 1) await attachImage(root, 'session-a', first.id, PNG)
is((await attachImage(root, 'session-a', first.id, PNG)).code, 'too-many', 'a note refuses a twenty-first image')
is((await listNotes(root, 'session-a')).find((note) => note.id === first.id)?.images.length, 20, 'and keeps the twenty it has')

const oneImage = (await listNotes(root, 'session-a')).find((note) => note.id === first.id).images[0]
is((await detachImage(root, 'session-a', first.id, oneImage.name)).value?.name, oneImage.name, 'an image can be removed on its own')
is((await listNotes(root, 'session-a')).find((note) => note.id === first.id)?.images.length, 19, 'and the note lists one fewer')
is((await detachImage(root, 'session-a', first.id, '..\\x.png')).code, 'bad-request', 'a name outside the directory is refused')
is((await detachImage(root, 'session-a', second.id, `${first.id}-02.png`)).code, 'bad-request', 'and one belonging to another note')

// Deleting a note takes its images with it; nothing else is touched.
const doomed = (await createNote(root, 'session-f', 'with a picture')).value
await attachImage(root, 'session-f', doomed.id, PNG)
await removeNote(root, 'session-f', doomed.id)
is(await readdir(join(root, '.dsh-notes', 'session-f', 'assets')), [], 'deleting a note deletes its images')
is(await countNotes(root, 'session-f'), 0, 'and the conversation counts none')

// Notes read back in the order they were made: a new one is appended below the
// ones already on the page, not pushed onto the top.
const earlier = (await createNote(root, 'session-g', 'first')).value
await new Promise((resolve) => setTimeout(resolve, 5))
const later = (await createNote(root, 'session-g', 'second')).value
is(
  (await listNotes(root, 'session-g')).map((note) => note.id),
  [earlier.id, later.id],
  'a conversation lists its notes oldest first',
)

// Two writes for one note arrive together: they run in the order the requests
// arrived, so the last text is the one that stays — and a save racing a delete
// cannot put the note back after it was removed.
const raced = (await createNote(root, 'session-h', 'start')).value
await Promise.all([
  saveNote(root, 'session-h', raced.id, 'first write'),
  saveNote(root, 'session-h', raced.id, 'second write'),
])
is((await listNotes(root, 'session-h')).map((note) => note.text), ['second write'], 'the last of two saves at once is the text that stays')
await Promise.all([
  saveNote(root, 'session-h', raced.id, 'written while it was deleted'),
  removeNote(root, 'session-h', raced.id),
])
is(await listNotes(root, 'session-h'), [], 'a save racing a delete does not put the note back')
is((await saveNote(root, 'session-h', raced.id, 'after')).code, 'not-found', 'and the note stays gone')

// A conversation that is stored but not open: its working directory can only
// come from persistence. Every row in the sidebar is in this state until it is
// opened, so resolving it is the normal case, not an edge case.
const stored = new Map([['session-d', root]])
await createNote(root, 'session-d')

const registry = {
  get: (id) => {
    if (id === 'ws-1') return { id: 'ws-1', path: root, sessionIds: ['session-a', 'session-b'] }
    if (id === 'ws-2') return { id: 'ws-2', path: root, sessionIds: ['session-a', 'session-d'] }
    return undefined
  },
}
const live = new Map([['session-a', root], ['session-b', root]])
const ctx = {
  sessions: { get: (id) => (live.has(id) ? { header: { cwd: live.get(id) } } : undefined) },
  get: (name) => {
    if (name === 'workspaceRegistry') return registry
    if (name === 'sessionPersistence') {
      return {
        stat: async (id) => (stored.has(id) ? { header: { id, cwd: stored.get(id) }, revision: 1 } : undefined),
      }
    }
    return undefined
  },
}

is(await countsBySession(ctx, ['session-a', 'session-b', 'session-z']), { value: { 'session-a': 1, 'session-b': 1 } }, 'counts answer per conversation and skip unknown ids')
is(await countsBySession(ctx, ['session-d']), { value: { 'session-d': 1 } }, 'and a stored, unopened conversation is counted through persistence')
is(await countsByWorkspace(ctx, ['ws-1', 'ws-z']), { value: { 'ws-1': 2 } }, 'a workspace adds up its conversations')
is(await countsByWorkspace(ctx, ['ws-2']), { value: { 'ws-2': 2 } }, 'including ones it never opened')

await removeNote(root, 'session-b', second.id)
is(await countsByWorkspace(ctx, ['ws-1']), { value: { 'ws-1': 1 } }, 'and the sum follows a deletion')

await rm(root, { recursive: true, force: true })
console.log('host OK — notes are per conversation, workspaces add them up')
