/**
 * Probe: does the count store ever ask again after a lost answer?
 *
 * `note-counts.js` removes a batch from `queued`/`onWire` before the request
 * settles and never puts it back: a failed batch relies on a later
 * `ensureSessionCounts` call, and an answer that omits an id is recorded in
 * `unanswered`, which no code path ever clears. The components call
 * `ensureSessionCounts` only from a mount effect, so this script drives the
 * store exactly that way (once per "mount") and counts the requests actually
 * sent.
 */
globalThis.document = { baseURI: 'http://dsh.test/' }

let calls = 0
let respond = () => Response.json({ sessions: {} })
globalThis.fetch = async () => {
  calls += 1
  return respond()
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Case 1: the batch fails once, then the route works.
const failing = await import('../../../src/client/note-counts.js?case=failure')
respond = () => { throw new Error('route down') }
failing.ensureSessionCounts(['session-a']) // the row mounts
await wait(400)
const afterFailure = calls
calls = 0
respond = () => Response.json({ sessions: { 'session-a': 3 } })
await wait(5500) // the cooldown has long expired
console.log(`after a failed batch: ${afterFailure} request(s); 5.5 s later: ${calls} more (no retry without a new mount)`)
failing.ensureSessionCounts(['session-a']) // only a fresh mount asks again
await wait(400)
console.log(`a fresh mount asks again: ${calls} request(s), count = ${failing.sessionCountOf('session-a')}`)

// Case 2: the answer omits the id (an unopened Session the Host could not
// resolve yet). The row keeps asking on every render, but never on a new mount.
calls = 0
const omitting = await import('../../../src/client/note-counts.js?case=omission')
respond = () => Response.json({ sessions: {} })
omitting.ensureSessionCounts(['session-b'])
await wait(400)
const first = calls
calls = 0
for (let mount = 0; mount < 3; mount += 1) {
  omitting.ensureSessionCounts(['session-b']) // what a remount does
  await wait(400)
}
console.log(`omitted id: first ask sent ${first} request(s); three later mounts sent ${calls} (unanswered is never cleared)`)
console.log('probe-counts-retry done')