/**
 * "This Session's notes changed somewhere else."
 *
 * The stash button lives in the prompt composer, outside the notes page, and a
 * page kept mounted (the right Sidebar keeps its tabs alive) would otherwise go
 * on showing a list that is one note short until it is reopened. The count store
 * already tells the sidebar; this tells the page.
 *
 * One listener set, no payload beyond the Session: a page re-reads its own list
 * rather than receiving a list it did not ask for.
 */

/** Mounted pages and anything else that wants to know. */
const listeners = new Set()

/**
 * Subscribe to note-list changes.
 * @param {(sessionId: string) => void} listener - called with the Session whose notes changed.
 * @returns {() => void} unsubscribe.
 */
export function subscribeNoteListChanged(listener) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * Announce that one Session's notes changed outside the page.
 * @param {string} sessionId - session identity.
 */
export function notifyNoteListChanged(sessionId) {
  for (const listener of listeners) listener(sessionId)
}
