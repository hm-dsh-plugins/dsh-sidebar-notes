/**
 * The notes control in the prompt composer's tool row.
 *
 * A left click opens the Session's notes over the composer: the list to browse,
 * one click to put a note into the prompt, and one more to turn what is being
 * written into a note. Reading what you stashed and stashing what you wrote are
 * the same loop, so they are the same panel.
 *
 * The panel is this plugin's own. A client plugin cannot import the app's
 * primitives, so placement, outside-click dismissal and the surface are built
 * here; only the menu material (fill and backdrop filter) is borrowed, so it
 * looks like the menus the app already opens.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { insertNote } from './insert.js'
import { NotesIcon } from './NotesIcon.jsx'
import { callHost } from './notes-api.js'
import { useNotesStyles } from './notes-styles.js'
import { when } from './stamp.js'
import { stashPrompt } from './stash.js'

/** The panel's width; placement uses it to keep the panel on screen. */
const PANEL_WIDTH = 320

/** Margin between the panel and the viewport edge. */
const EDGE = 12

/**
 * One line's worth of a note, for the panel's list.
 * @param {string} text - the note's text.
 * @returns {string | undefined} its first non-blank line, shortened, or
 *   undefined for a note that holds only images.
 */
function summaryOf(text) {
  const line = text.split('\n').map((part) => part.trim()).find((part) => part !== '')
  if (line === undefined) return undefined
  return line.length > 56 ? `${line.slice(0, 56)}…` : line
}

/**
 * The prompt composer's notes control.
 * @param props - session-scope slot props: the Session, this plugin's dictionary,
 * the prompt's read/write faces, and the faces that resolve or mint attachments.
 * @returns the button, and the panel while it is open.
 */
export function PromptNotesButton({
  sessionId, t, useInput, inputActions, draftAttachments, createDrafts, releaseDrafts,
}) {
  useNotesStyles()
  const draft = useInput?.((state) => state.draft) ?? ''
  const attachmentIds = useInput?.((state) => state.attachmentIds) ?? []

  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  /** Where the panel sits while open; undefined means closed. */
  const [anchor, setAnchor] = useState(undefined)
  /** The list, once it has arrived; undefined while it is being read. */
  const [notes, setNotes] = useState(undefined)
  const [failure, setFailure] = useState(undefined)
  const [busy, setBusy] = useState(false)

  const open = anchor !== undefined

  const toggle = () => {
    if (open) {
      setAnchor(undefined)
      return
    }
    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    setAnchor({
      left: Math.max(EDGE, Math.min(rect.left, window.innerWidth - PANEL_WIDTH - EDGE)),
      bottom: window.innerHeight - rect.top + 8,
    })
  }

  // Read the list on every open: the notes page beside the composer may have
  // changed it, and a stale list in a panel about to be clicked is worse than
  // the read.
  useEffect(() => {
    if (!open) return
    let alive = true
    setNotes(undefined)
    setFailure(undefined)
    callHost('list', { sessionId })
      .then((result) => { if (alive) setNotes(result.notes) })
      .catch((cause) => { if (alive) setFailure(cause.message) })
    return () => { alive = false }
  }, [open, sessionId])

  // Dismissal: a pointer anywhere else, or Escape. The pointerdown listener runs
  // before the button's own click, so a click on the button falls through to the
  // toggle above instead of closing and immediately reopening.
  useEffect(() => {
    if (!open) return
    const onDown = (event) => {
      if (panelRef.current?.contains(event.target)) return
      if (buttonRef.current?.contains(event.target)) return
      setAnchor(undefined)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setAnchor(undefined)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  // The note is text *and* images; the panel closes only once both have landed,
  // because a half-inserted note is easier to retry from here than to finish by
  // hand in the prompt.
  const onInsert = async (note) => {
    if (inputActions === undefined) return
    const result = await insertNote({
      note, inputActions, sessionId, draft, createDrafts, releaseDrafts,
    })
    if (!result.textInserted) return
    if (result.error !== undefined) {
      setFailure(result.error)
      return
    }
    setAnchor(undefined)
  }

  const onStash = async () => {
    if (busy || inputActions === undefined) return
    setBusy(true)
    setFailure(undefined)
    try {
      const note = await stashPrompt({
        sessionId,
        text: draft,
        attachmentIds,
        resolveAttachments: draftAttachments,
        inputActions,
      })
      // Nothing to take leaves the panel open; a stored note closes it.
      if (note !== undefined) setAnchor(undefined)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  // Only text and images make a note. A prompt holding a document alone has
  // nothing this panel can store, so the button is not left looking ready and
  // then doing nothing when pressed.
  const stashable = (draftAttachments?.(attachmentIds) ?? [])
    .filter((attachment) => attachment.kind === 'image').length
  const ready = draft.trim() !== '' || stashable > 0
  const filesOnly = !ready && attachmentIds.length > 0

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="dsh-notes-stash"
        data-dsh-notes-stash
        data-state={failure === undefined ? undefined : 'failed'}
        title={failure ?? t('panel.hint')}
        aria-label={t('panel.hint')}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={inputActions === undefined}
        onClick={toggle}
      >
        <NotesIcon size={18} />
      </button>

      {open && createPortal(
        <div
          ref={panelRef}
          className="dsh-notes-panel"
          data-dsh-notes-panel
          style={{ left: `${anchor.left}px`, bottom: `${anchor.bottom}px` }}
          role="dialog"
          aria-label={t('panel.title')}
        >
          <div className="dsh-notes-panel-head">{t('panel.title')}</div>
          <div className="dsh-notes-panel-body">
            {failure !== undefined && <p className="dsh-notes-panel-error">{failure}</p>}
            {notes === undefined && failure === undefined && (
              <p className="dsh-notes-panel-empty">{t('loading')}</p>
            )}
            {notes !== undefined && notes.length === 0 && (
              <p className="dsh-notes-panel-empty">{t('empty.hint')}</p>
            )}
            {notes !== undefined && notes.length > 0 && (
              <ul className="dsh-notes-panel-list">
                {notes.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      className="dsh-notes-panel-item"
                      title={t('panel.insert')}
                      onClick={() => { void onInsert(note) }}
                    >
                      <span className="dsh-notes-panel-stamp">{when(note.createdAt)}</span>
                      <span className="dsh-notes-panel-text">{summaryOf(note.text) ?? t('panel.imageOnly')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="dsh-notes-panel-foot">
            <button
              type="button"
              className="dsh-notes-panel-stash"
              disabled={busy || !ready}
              title={filesOnly ? t('panel.filesOnly') : undefined}
              onClick={() => { void onStash() }}
            >
              {t('panel.stash')}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
