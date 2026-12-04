/**
 * Runs `insertNote` outside a browser against a stub prompt.
 *
 * The insert has two halves that travel by different roads — a draft edit for
 * the text, and browser files turned into draft attachments for the images — and
 * several ways to half-fail. This covers the ones a user can reach: a prompt
 * that refuses the text, images that cannot be read back, and a prompt that
 * refuses the attachments it was handed.
 */
const requests = []

globalThis.document = { baseURI: 'http://host/' }
globalThis.fetch = async (url) => {
  const path = String(url)
  requests.push(path)
  if (path.includes('gone')) return new Response('', { status: 404 })
  return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
    status: 200,
    headers: { 'Content-Type': 'image/png' },
  })
}

const { insertNote } = await import('../src/client/insert.js')

/** One prompt state: the text it holds, the caret, and what it accepted. */
function prompt({ draft = '', caret = draft.length, acceptText = true, acceptImages = true } = {}) {
  const inserted = []
  const attached = []
  let released = []
  return {
    inserted,
    attached,
    released: () => released,
    inputActions: {
      captureInsertion: () => ({ start: caret, end: caret, draftRev: 1 }),
      insertText: (text) => { if (!acceptText) return false; inserted.push(text); return true },
      addAttachments: (ids) => { if (!acceptImages) return false; attached.push(...ids); return true },
    },
    createDrafts: (_sessionId, files) => files.map((file, index) => ({ id: `draft-${index}`, file })),
    releaseDrafts: (drafts) => { released = drafts },
  }
}

const image = (name, path = `/tmp/${name}`) => ({ name, path })
const note = (text, images = []) => ({ text, images })

/** Assert one value. */
function is(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

// Text and images both land: the text at the caret, the images as attachments.
{
  const face = prompt({ draft: 'before' })
  const result = await insertNote({
    note: note('pasted', [image('a.png')]),
    inputActions: face.inputActions,
    sessionId: 's',
    draft: 'before',
    createDrafts: face.createDrafts,
    releaseDrafts: face.releaseDrafts,
  })
  is(face.inserted, ['\npasted'], 'the note text is inserted with a separating line')
  is(face.attached, ['draft-0'], 'and its image becomes an attachment')
  is(result, { textInserted: true, images: 1, failed: 0 }, 'both halves are reported')
}

// The separator follows the line the caret is on, not the end of the draft.
{
  const face = prompt({ draft: 'one\ntwo', caret: 3 })
  await insertNote({
    note: note('mid'), inputActions: face.inputActions, sessionId: 's', draft: 'one\ntwo',
  })
  is(face.inserted, ['\nmid'], 'a caret mid-line starts the note on its own line')
}
{
  const face = prompt({ draft: 'one\n', caret: 4 })
  await insertNote({
    note: note('next'), inputActions: face.inputActions, sessionId: 's', draft: 'one\n',
  })
  is(face.inserted, ['next'], 'a caret after a newline adds no second one')
}

// A refused text edit costs nothing else: no image is fetched and no note is
// reported as inserted.
{
  requests.length = 0
  const face = prompt({ draft: 'typed', acceptText: false })
  const result = await insertNote({
    note: note('note', [image('a.png')]),
    inputActions: face.inputActions,
    sessionId: 's',
    draft: 'typed',
    createDrafts: face.createDrafts,
    releaseDrafts: face.releaseDrafts,
  })
  is(requests.length, 0, 'a refused insert sends no request')
  is(result, { textInserted: false, images: 0, failed: 0 }, 'and reports nothing inserted')
}

// An image-only note whose image cannot be read back is a failure, not a
// success that leaves the prompt untouched.
{
  const face = prompt({ draft: '' })
  const result = await insertNote({
    note: note('', [image('gone.png', '/tmp/gone.png')]),
    inputActions: face.inputActions,
    sessionId: 's',
    draft: '',
    createDrafts: face.createDrafts,
    releaseDrafts: face.releaseDrafts,
  })
  is(result.images, 0, 'the image is not attached')
  is(result.failed, 1, 'it is counted as unreadable')
  is(typeof result.error, 'string', 'and the caller is told, rather than shown a success')
  is(face.inserted, [], 'nothing textual was inserted either')
}

// A prompt that refuses the attachments gets its drafts back.
{
  const face = prompt({ draft: '', acceptImages: false })
  const result = await insertNote({
    note: note('', [image('a.png')]),
    inputActions: face.inputActions,
    sessionId: 's',
    draft: '',
    createDrafts: face.createDrafts,
    releaseDrafts: face.releaseDrafts,
  })
  is(face.released().map((draft) => draft.id), ['draft-0'], 'the refused drafts are released')
  is(typeof result.error, 'string', 'and the refusal is reported')
}

// Without the conversation service there is nothing to attach into: the text is
// still inserted, and the caller learns why the images stayed behind.
{
  const face = prompt({ draft: '' })
  const result = await insertNote({
    note: note('text', [image('a.png')]),
    inputActions: face.inputActions,
    sessionId: 's',
    draft: '',
  })
  is(face.inserted, ['text'], 'the text still goes in')
  is(typeof result.error, 'string', 'and the missing image half is reported')
}

console.log('insert OK — text at the caret, images attached, every half-failure reported')