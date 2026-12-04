/**
 * Probe: the panel's 「暂存当前输入」 with only a non-image attachment.
 *
 * `PromptNotesButton` enables the button from `draft.trim() !== '' ||
 * attachmentIds.length > 0`, but `stashPrompt` only keeps image attachments.
 * A prompt that holds only a file (a PDF, say) enables the button, and pressing
 * it calls the store with nothing to store.
 */
globalThis.document = { baseURI: 'http://dsh.test/' }

let calls = 0
globalThis.fetch = async () => {
  calls += 1
  return Response.json({ note: { id: '1', text: '', createdAt: 1, images: [] } })
}

const { stashPrompt } = await import('../../../src/client/stash.js')

const result = await stashPrompt({
  sessionId: 'session-a',
  text: '   ',
  attachmentIds: ['file-1'],
  resolveAttachments: () => [{ kind: 'file', id: 'file-1', file: new File(['%PDF'], 'a.pdf') }],
  inputActions: {
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 1 }),
    setDraft: () => {},
    removeAttachment: () => {},
  },
})

console.log('stash result:', result, 'requests:', calls)
if (result !== undefined) throw new Error('expected the stash to be a no-op')
if (calls !== 0) throw new Error('expected no request for a prompt with only a file')
console.log('the button was enabled by the attachment alone, and pressing it does nothing visible')