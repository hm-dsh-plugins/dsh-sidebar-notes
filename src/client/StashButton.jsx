/**
 * The stash button in the prompt composer: one click turns what is being
 * written there into a note.
 *
 * It belongs here rather than on the notes page because this is where the text
 * it takes lives — the same prompt, one door. A copy on the page would be a
 * second door to the same prompt, and the two would have to agree about when it
 * had already been emptied.
 *
 * The button is an icon the way the composer's other tool-row controls are, so
 * it reads as part of that row. It goes quiet (40%) while the prompt holds
 * nothing, and carries the failure in its own title when the Host refuses.
 */
import { useState } from 'react'
import { NotesIcon } from './NotesIcon.jsx'
import { useNotesStyles } from './notes-styles.js'
import { stashPrompt } from './stash.js'

/**
 * The prompt composer's stash control.
 * @param props - session-scope slot props: the Session, this plugin's dictionary,
 * and the prompt's read/write faces.
 * @returns the button.
 */
export function StashButton({ sessionId, t, useInput, inputActions, draftAttachments }) {
  useNotesStyles()
  const draft = useInput?.((state) => state.draft) ?? ''
  const attachmentIds = useInput?.((state) => state.attachmentIds) ?? []
  const [busy, setBusy] = useState(false)
  /** The last refusal, shown as the button's own title until the next try. */
  const [failure, setFailure] = useState(undefined)

  const onStash = async () => {
    if (busy || inputActions === undefined) return
    setBusy(true)
    setFailure(undefined)
    try {
      await stashPrompt({ sessionId, text: draft, attachmentIds, resolveAttachments: draftAttachments, inputActions })
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const ready = draft.trim() !== '' || attachmentIds.length > 0

  return (
    <button
      type="button"
      className="dsh-notes-stash"
      data-dsh-notes-stash
      data-state={failure === undefined ? undefined : 'failed'}
      title={failure ?? t('stash.hint')}
      aria-label={t('stash.hint')}
      disabled={busy || inputActions === undefined || !ready}
      onClick={() => { void onStash() }}
    >
      <NotesIcon size={18} />
    </button>
  )
}
