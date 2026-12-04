/**
 * Probe: does `insertNote` report a failed image read to its callers?
 *
 * `src/client/insert.js` counts images it could not read (`failed`) but the two
 * callers (`NotesBody.onInsert`, `PromptNotesButton.onInsert`) only look at
 * `textInserted` and `error`. This script drives the real module with a stubbed
 * `fetch` to show what each case returns, and asserts what the callers would
 * therefore do.
 */
globalThis.document = { baseURI: 'http://dsh.test/' }

/** What the stubbed `fetch` should answer, one entry per call. */
let plan = []

const fetched = []
globalThis.fetch = async (url) => {
  fetched.push(String(url))
  const answer = plan.shift()
  if (answer === 'fail') return new Response('nope', { status: 500 })
  return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
    status: 200,
    headers: { 'content-type': 'image/png' },
  })
}

const { insertNote } = await import('../../../src/client/insert.js')

function actions({ acceptText = true, acceptAttachments = true } = {}) {
  const inserts = []
  const attached = []
  return {
    inserts,
    attached,
    captureInsertion: () => ({ start: 2, end: 2, draftRev: 7 }),
    insertText: (text, at) => { inserts.push({ text, at }); return acceptText },
    addAttachments: (ids) => { attached.push(ids); return acceptAttachments },
  }
}

function same(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

function image(name) {
  return { name, path: `C:\\work\\.dsh-notes\\s1\\assets\\${name}` }
}

// 1. An image-only note whose one image cannot be read.
plan = ['fail']
const onlyImage = actions()
const r1 = await insertNote({
  note: { text: '', images: [image('a.png')] },
  inputActions: onlyImage,
  sessionId: 's1',
  draft: '',
  createDrafts: () => [],
  releaseDrafts: () => {},
})
console.log('image-only note, fetch fails ->', r1)
same(r1, { textInserted: true, images: 0, failed: 1 }, 'image-only failure result')
same(r1.error, undefined, 'image-only failure is not an error')
same(onlyImage.inserts, [], 'nothing textual was inserted')
// The two callers branch on `textInserted` and `error` only, so both conclude
// "inserted": NotesBody shows the check mark, the panel closes.
console.log('  what the callers do: error === undefined -> success; the panel/check mark says "inserted"')

// 2. A text note whose image cannot be read.
plan = ['fail']
const withText = actions()
const r2 = await insertNote({
  note: { text: 'remember this', images: [image('b.png')] },
  inputActions: withText,
  sessionId: 's1',
  draft: 'typed so far',
  createDrafts: () => [],
  releaseDrafts: () => {},
})
console.log('text+image, fetch fails ->', r2)
same(r2, { textInserted: true, images: 0, failed: 1 }, 'text note with failed image')
same(r2.error, undefined, 'a partly inserted note is not an error')
same(withText.inserts, [{ text: '\nremember this', at: { start: 2, end: 2, draftRev: 7 } }], 'text inserted first')

// 3. Successful path: files reach `createDrafts`, ids reach `addAttachments`.
plan = ['ok', 'ok']
const good = actions()
const drafts = []
const released = []
const r3 = await insertNote({
  note: { text: 'hi', images: [image('c.png'), image('d.png')] },
  inputActions: good,
  sessionId: 's1',
  draft: '',
  createDrafts: (sessionId, files) => {
    drafts.push(...files)
    return files.map((_, index) => ({ id: `draft-${index}` }))
  },
  releaseDrafts: (given) => { released.push(...given.map((draft) => draft.id)) },
})
console.log('success ->', r3, 'files:', drafts.map((file) => `${file.name}:${file.type}`))
same(r3, { textInserted: true, images: 2, failed: 0 }, 'successful result')
same(good.attached, [['draft-0', 'draft-1']], 'draft ids go to addAttachments')
same(released, [], 'nothing is released when the prompt accepts')

// 4. Busy prompt: the minted drafts are released and the failure is reported.
plan = ['ok']
const busy = actions({ acceptAttachments: false })
const releasedIds = []
const r4 = await insertNote({
  note: { text: '', images: [image('e.png')] },
  inputActions: busy,
  sessionId: 's1',
  draft: '',
  createDrafts: () => [{ id: 'draft-x' }],
  releaseDrafts: (given) => { releasedIds.push(...given.map((draft) => draft.id)) },
})
console.log('busy prompt ->', r4, 'released:', releasedIds)
same(releasedIds, ['draft-x'], 'a refused batch gives its drafts back')
same(typeof r4.error, 'string', 'a refused batch is reported')

// 5. A refused text edit costs no network round trip.
plan = []
fetched.length = 0
const refused = actions({ acceptText: false })
const r5 = await insertNote({
  note: { text: 'x', images: [image('f.png')] },
  inputActions: refused,
  sessionId: 's1',
  draft: '',
  createDrafts: () => [],
})
console.log('text edit refused ->', r5, 'fetches:', fetched.length)
same(r5, { textInserted: false, images: 0, failed: 0 }, 'refused text edit result')
same(fetched.length, 0, 'a refused text edit fetches no image')

console.log('probe-insert-images OK')