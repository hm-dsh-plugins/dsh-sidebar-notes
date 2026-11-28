/**
 * The notes page: a header naming the workspace the notes belong to, then one
 * grouped surface — the composer stays at its top and every note sits below it,
 * newest first.
 *
 * The composer is where a note starts: what it holds when 「添加」 is pressed
 * becomes that note's first text, so nothing is created empty. Each note is a
 * plain textarea afterwards, because a note is a plain-text file. A row also
 * carries its own actions: copy the text, push it into the composer, or delete
 * it. The page owns only the drawing and focus; `useNotes` owns the list, the
 * drafts and when they are written.
 *
 * An image belongs to the whole note, not to a point inside its text: the note
 * is still one text file, and the picture is a file beside it. Pasting or
 * picking one adds a thumbnail below that note's textarea, and clicking the
 * thumbnail shows it at full size.
 */
import { useEffect, useRef, useState } from 'react'
import { CheckIcon, CloseIcon, CopyIcon, ImageIcon, InsertIcon, TrashIcon } from './NotesIcon.jsx'
import { imageUrl } from './notes-api.js'
import { useNotes } from './use-notes.js'
import { useNotesStyles } from './notes-styles.js'

/** Created-at caption: local, minute precision, no seconds to glance past. */
const stampFormat = new Intl.DateTimeFormat(undefined, {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/**
 * The created-at caption.
 * @param {number} milliseconds - epoch milliseconds.
 * @returns {string} the local time.
 */
function when(milliseconds) {
  return stampFormat.format(new Date(milliseconds))
}

/**
 * The last segment of a workspace directory.
 * @param {string} path - absolute directory.
 * @returns {string} its final segment.
 */
function workspaceName(path) {
  const segments = path.split(/[\\/]+/u).filter((segment) => segment.length > 0)
  return segments.length === 0 ? path : segments[segments.length - 1]
}

/**
 * The images one clipboard event carries.
 *
 * A screenshot arrives as `files`; a copied image may arrive as an `item`
 * instead, which is the same blob under another name. Anything that is not an
 * image is left to the browser, so pasting text or a file path still works.
 * @param {DataTransfer | null | undefined} data - the clipboard payload.
 * @returns {File[]} the images in it.
 */
function imageFiles(data) {
  if (data === null || data === undefined) return []
  const fromFiles = [...(data.files ?? [])].filter((file) => file.type.startsWith('image/'))
  if (fromFiles.length > 0) return fromFiles
  return [...(data.items ?? [])]
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file) => file !== null)
}

/**
 * Give every block its content's height.
 * @param {Element} root - the page element holding the blocks.
 */
function fitAreas(root) {
  for (const area of root.querySelectorAll('textarea[data-note-id]')) {
    // A page kept mounted while another tab shows measures zero; writing that
    // height back would collapse every block until the next keystroke.
    if (area.clientWidth === 0) continue
    area.style.height = 'auto'
    area.style.height = `${area.scrollHeight}px`
  }
}

/**
 * The notes page body.
 * @param props - the tab's standard slot props; `sessionId` names the workspace,
 * `useInput` reads the composer draft and `inputActions` writes into it,
 * `draftAttachments` resolves the prompt's attachment ids to browser files.
 * @returns the page.
 */
export function NotesBody({ sessionId, t, useSessions, useInput, inputActions, draftAttachments }) {
  useNotesStyles()
  const { notes, phase, error, add, attach, detach, edit, flushNow, remove, fail, reload } = useNotes(sessionId)
  // The workspace root, read from the same Session snapshot the `files` page's
  // header uses — the caption needs no Host round trip.
  const cwd = useSessions((sessions) => sessions.byId[sessionId]?.cwd)
  // The composer's current text, so an insert can tell whether it needs a
  // separating line break, and so 「暂存」 knows what it would take. The hook is
  // absent only where the conversation plugin is, and there the insert and
  // stash buttons are hidden anyway.
  const draft = useInput?.((state) => state.draft) ?? ''
  /** The prompt's attachments; an id is runtime-only, the file is resolved at use. */
  const attachmentIds = useInput?.((state) => state.attachmentIds) ?? []
  const [adding, setAdding] = useState(false)
  const [stashing, setStashing] = useState(false)
  /** What the composer holds; it becomes the next note's text. */
  const [composer, setComposer] = useState('')
  const rootRef = useRef(null)
  const bodyRef = useRef(null)
  const composerRef = useRef(null)
  // The row whose bin awaits its second click, the row that just copied, and the
  // row that just went into the composer.
  const [confirming, setConfirming] = useState(undefined)
  const [copiedNote, setCopiedNote] = useState(undefined)
  const [insertedNote, setInsertedNote] = useState(undefined)
  const copiedTimer = useRef(undefined)
  const insertedTimer = useRef(undefined)
  /** The list length the last render showed; a grow means a note was added. */
  const previousCount = useRef(undefined)
  const fileInputRef = useRef(null)
  /** The note a picked file belongs to; the page has one picker, not one per row. */
  const pickTarget = useRef(undefined)
  /** What the full-size view shows, if anything. */
  const [preview, setPreview] = useState(undefined)
  /** Images being stored, counted per note id. */
  const [uploading, setUploading] = useState({})

  useEffect(() => () => {
    clearTimeout(copiedTimer.current)
    clearTimeout(insertedTimer.current)
  }, [])

  const onCopy = async (note) => {
    try {
      await navigator.clipboard.writeText(note.text)
      setCopiedNote(note.id)
      clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => { setCopiedNote(undefined) }, 1500)
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : String(cause))
    }
  }

  // Append the note to the composer draft. The insertion point is collapsed at
  // the caret, or at the end of a selection: inserting over a selection would
  // replace text the user had picked, and nothing here is meant to delete.
  const onInsert = (note) => {
    if (inputActions === undefined) return
    const separator = draft === '' || draft.endsWith('\n') ? '' : '\n'
    const caret = inputActions.captureInsertion()
    const at = { start: caret.end, end: caret.end, draftRev: caret.draftRev }
    if (!inputActions.insertText(`${separator}${note.text}`, at)) return
    setInsertedNote(note.id)
    clearTimeout(insertedTimer.current)
    insertedTimer.current = setTimeout(() => { setInsertedNote(undefined) }, 1500)
  }

  // Two clicks, one button: the first arms the bin, the second deletes. The
  // element is the same in both states, so keyboard focus is never dropped.
  const onRemove = (id) => {
    if (confirming !== id) {
      setConfirming(id)
      return
    }
    setConfirming(undefined)
    void remove(id)
  }

  /** Raise or lower one note's count of images still being stored. */
  const bumpUploading = (noteId, delta) => {
    setUploading((current) => {
      const next = { ...current }
      const count = (next[noteId] ?? 0) + delta
      if (count <= 0) delete next[noteId]
      else next[noteId] = count
      return next
    })
  }

  /**
   * Store every image among the given files under one note.
   * @param {string} noteId - the note that owns them.
   * @param {File[]} files - what the user pasted or picked.
   */
  const attachFiles = async (noteId, files) => {
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) {
      fail(t('image.unsupported'))
      return
    }
    bumpUploading(noteId, images.length)
    try {
      for (const file of images) await attach(noteId, file)
    } finally {
      bumpUploading(noteId, -images.length)
    }
  }

  /** Open the page's one file picker for one note. */
  const onPickImages = (noteId) => {
    pickTarget.current = noteId
    fileInputRef.current?.click()
  }

  const onFilesPicked = (event) => {
    const files = [...(event.target.files ?? [])]
    // Clearing lets the same file be chosen again after it was removed.
    event.target.value = ''
    const noteId = pickTarget.current
    pickTarget.current = undefined
    if (noteId === undefined || files.length === 0) return
    void attachFiles(noteId, files)
  }

  // A pasted image needs a note to belong to. The composer's text, if there is
  // any, becomes that note and is cleared; the images join it. If not one image
  // is stored, the note goes away again rather than staying behind empty.
  const onComposerPaste = async (event) => {
    const files = imageFiles(event.clipboardData)
    if (files.length === 0) return
    event.preventDefault()
    const text = composer.trim()
    const note = await add(text)
    if (note === undefined) return
    if (text !== '') setComposer('')
    bumpUploading(note.id, files.length)
    try {
      for (const file of files) {
        const image = await attach(note.id, file)
        if (image === undefined) {
          await remove(note.id)
          return
        }
      }
    } finally {
      bumpUploading(note.id, -files.length)
    }
  }

  const onNotePaste = (noteId, event) => {
    const files = imageFiles(event.clipboardData)
    if (files.length === 0) return
    event.preventDefault()
    void attachFiles(noteId, files)
  }

  // 「暂存」 takes the prompt's text and images into a new note, then lets the
  // prompt go of them. The pictures are read from the browser files the composer
  // still holds, so nothing travels through the Host twice.
  //
  // Everything is stored before the prompt is cleared: a stash that fails
  // halfway removes its note and leaves the prompt exactly as it was, because
  // losing what someone was writing is worse than making them press again.
  const onStash = async () => {
    if (stashing || inputActions === undefined) return
    const text = draft.trim()
    const images = (draftAttachments?.(attachmentIds) ?? [])
      .filter((attachment) => attachment.kind === 'image')
    if (text === '' && images.length === 0) return

    // The prompt as the button saw it. Storing a picture takes a moment, and if
    // the draft moved on in that moment the clear would delete what was typed
    // since — so it only clears the prompt it actually took.
    const taken = inputActions.captureInsertion().draftRev

    setStashing(true)
    try {
      const note = await add(text)
      if (note === undefined) return
      bumpUploading(note.id, images.length)
      try {
        for (const image of images) {
          const stored = await attach(note.id, image.file)
          if (stored === undefined) {
            await remove(note.id)
            return
          }
        }
      } finally {
        bumpUploading(note.id, -images.length)
      }

      if (inputActions.captureInsertion().draftRev !== taken) return
      inputActions.setDraft('')
      for (const image of images) {
        try {
          inputActions.removeAttachment(image.id)
        } catch {
          // The note already holds the picture. A prompt that keeps a copy of
          // the id is visible to the user, who can drop it there.
        }
      }
    } finally {
      setStashing(false)
    }
  }

  // Every block takes its content's height. The height depends on the text that
  // just changed, so this runs whenever the list does.
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    fitAreas(root)
  }, [notes])

  // Newest note goes to the bottom of the list, so an add may land below the
  // fold. After the heights above are settled, follow it down. The first count
  // is the list arriving, not a note being added, so it does not scroll.
  useEffect(() => {
    const body = bodyRef.current
    const previous = previousCount.current
    previousCount.current = notes.length
    if (body === null || previous === undefined || notes.length <= previous) return
    body.scrollTop = body.scrollHeight
  }, [notes])

  // A narrower pane re-wraps every note. The text did not change, so the
  // effect above does not run; the width did, so the heights are measured again.
  useEffect(() => {
    const root = rootRef.current
    if (root === null || typeof ResizeObserver === 'undefined') return
    let width = root.clientWidth
    const observer = new ResizeObserver(() => {
      if (root.clientWidth === width) return
      width = root.clientWidth
      fitAreas(root)
    })
    observer.observe(root)
    return () => { observer.disconnect() }
  }, [])

  // The composer grows with its text, so a wrapped thought is visible before it
  // becomes a note. It never shrinks below one line: `auto` is the empty height.
  useEffect(() => {
    const area = composerRef.current
    if (area === null) return
    area.style.height = 'auto'
    area.style.height = `${area.scrollHeight}px`
  }, [composer])

  // The full-size view closes on Escape, the way a dialog does; the backdrop
  // behind it closes it too.
  useEffect(() => {
    if (preview === undefined) return
    const onKey = (event) => {
      if (event.key === 'Escape') setPreview(undefined)
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [preview])

  // Enter creates; Shift+Enter adds a line, because a thought with lines is
  // still one note. An IME's Enter confirms the candidate, so it creates nothing.
  const onSubmit = async () => {
    const text = composer.trim()
    if (text === '' || adding) return
    setAdding(true)
    try {
      const note = await add(text)
      if (note === undefined) return
      setComposer('')
      composerRef.current?.focus()
    } finally {
      setAdding(false)
    }
  }

  const statusOf = (note) => {
    if (note.status === 'saving') return t('status.saving')
    if (note.status === 'error') return t('status.error')
    return undefined
  }

  return (
    <div className="dsh-notes-page" data-dsh-notes-page ref={rootRef}>
      {/* No page title: the tab chip beside the page already names it, and the
          files page beside it draws its path without one. Only the workspace
          line is this page's own — and only once the Session's root is known. */}
      {cwd !== undefined && (
        <div className="dsh-notes-page-header">
          <span className="dsh-notes-scope" title={cwd} data-dsh-notes-scope>
            {t('scope.hint', { name: workspaceName(cwd) })}
          </span>
        </div>
      )}

      {phase === 'loading' && <p className="dsh-notes-loading">{t('loading')}</p>}

      {phase === 'failed' && (
        <div className="dsh-notes-failure">
          <p className="dsh-notes-failure-title">{t('error.title')}</p>
          <p className="dsh-notes-failure-text">{error}</p>
          <button type="button" className="dsh-notes-retry" onClick={() => { void reload() }}>{t('retry')}</button>
        </div>
      )}

      {phase === 'ready' && (
        <div className="dsh-notes-body" ref={bodyRef}>
          <div className="dsh-notes-card" data-dsh-notes-list>
            {notes.length === 0 && <p className="dsh-notes-note">{t('empty.hint')}</p>}

            {notes.map((note) => {
              const status = statusOf(note)
              return (
                <section
                  className="dsh-notes-block"
                  key={note.id}
                  data-dsh-note={note.id}
                  onMouseLeave={() => { setConfirming((current) => (current === note.id ? undefined : current)) }}
                >
                  <div className="dsh-notes-meta">
                    <time className="dsh-notes-stamp" dateTime={new Date(note.createdAt).toISOString()}>
                      {when(note.createdAt)}
                    </time>
                    {status !== undefined && (
                      <span className="dsh-notes-status" data-state={note.status} title={note.error}>
                        {status}
                      </span>
                    )}
                    <div className="dsh-notes-actions">
                      <button
                        type="button"
                        className="dsh-notes-image-add"
                        aria-label={t('image.add')}
                        title={t('image.add')}
                        onClick={() => { onPickImages(note.id) }}
                      >
                        <ImageIcon size={13} />
                      </button>
                      {inputActions !== undefined && (
                        <button
                          type="button"
                          className="dsh-notes-insert"
                          data-inserted={insertedNote === note.id ? 'true' : undefined}
                          disabled={note.text.length === 0}
                          aria-label={t(insertedNote === note.id ? 'inserted' : 'insert')}
                          title={t(insertedNote === note.id ? 'inserted' : 'insert')}
                          onClick={() => { onInsert(note) }}
                        >
                          {insertedNote === note.id ? <CheckIcon size={13} /> : <InsertIcon size={13} />}
                        </button>
                      )}
                      <button
                        type="button"
                        className="dsh-notes-copy"
                        data-copied={copiedNote === note.id ? 'true' : undefined}
                        disabled={note.text.length === 0}
                        aria-label={t(copiedNote === note.id ? 'copied' : 'copy')}
                        title={t(copiedNote === note.id ? 'copied' : 'copy')}
                        onClick={() => { void onCopy(note) }}
                      >
                        {copiedNote === note.id ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                      </button>
                      <button
                        type="button"
                        className="dsh-notes-remove"
                        data-confirming={confirming === note.id ? 'true' : undefined}
                        aria-label={t(confirming === note.id ? 'confirmRemove' : 'remove')}
                        title={t(confirming === note.id ? 'confirmRemove' : 'remove')}
                        onClick={() => { onRemove(note.id) }}
                      >
                        {confirming === note.id ? <span>{t('confirmRemove')}</span> : <TrashIcon size={13} />}
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="dsh-notes-area"
                    data-note-id={note.id}
                    value={note.text}
                    rows={1}
                    spellCheck={false}
                    placeholder={t('placeholder')}
                    aria-label={when(note.createdAt)}
                    onChange={(event) => { edit(note.id, event.target.value) }}
                    onPaste={(event) => { onNotePaste(note.id, event) }}
                    onBlur={() => { flushNow(note.id) }}
                  />
                  {(note.images.length > 0 || (uploading[note.id] ?? 0) > 0) && (
                    <ul className="dsh-notes-images" data-dsh-note-images={note.id}>
                      {note.images.map((image) => (
                        <li className="dsh-notes-image" key={image.name}>
                          <button
                            type="button"
                            className="dsh-notes-image-open"
                            aria-label={t('image.view')}
                            title={t('image.view')}
                            onClick={() => { setPreview(image) }}
                          >
                            <img src={imageUrl(image.path)} alt={image.name} loading="lazy" decoding="async" />
                          </button>
                          <button
                            type="button"
                            className="dsh-notes-image-remove"
                            aria-label={t('image.remove')}
                            title={t('image.remove')}
                            onClick={() => { void detach(note.id, image.name) }}
                          >
                            <CloseIcon size={10} />
                          </button>
                        </li>
                      ))}
                      {(uploading[note.id] ?? 0) > 0 && (
                        <li className="dsh-notes-image-pending">{t('image.uploading')}</li>
                      )}
                    </ul>
                  )}
                </section>
              )
            })}

            {error !== undefined && <p className="dsh-notes-banner">{error}</p>}

            {/* The composer sits below the newest note: the list runs downward,
                so the next one is written where the last one ended. What it
                holds when 「添加」 is pressed becomes that note's text, so a note
                is never created empty and then found again to be filled in. */}
            <div className="dsh-notes-composer">
              <textarea
                ref={composerRef}
                className="dsh-notes-composer-input"
                data-dsh-notes-composer
                rows={1}
                spellCheck={false}
                placeholder={t('placeholder')}
                value={composer}
                onChange={(event) => { setComposer(event.target.value) }}
                onPaste={(event) => { void onComposerPaste(event) }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  void onSubmit()
                }}
              />
              {inputActions !== undefined && (
                <button
                  type="button"
                  className="dsh-notes-composer-stash"
                  data-dsh-notes-stash
                  title={t('stash.hint')}
                  disabled={stashing || (draft.trim() === '' && attachmentIds.length === 0)}
                  onClick={() => { void onStash() }}
                >
                  {t('stash')}
                </button>
              )}
              <button
                type="button"
                className="dsh-notes-composer-add"
                data-dsh-notes-add
                disabled={adding || composer.trim() === ''}
                onClick={() => { void onSubmit() }}
              >
                {t('add')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One picker for the whole page: the row it was opened for is remembered
          while the dialog is up, so no row needs an input of its own. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={onFilesPicked}
      />

      {preview !== undefined && (
        <div
          className="dsh-notes-viewer"
          data-dsh-notes-viewer
          role="presentation"
          onClick={() => { setPreview(undefined) }}
        >
          <img className="dsh-notes-viewer-image" src={imageUrl(preview.path)} alt={preview.name} />
        </div>
      )}
    </div>
  )
}
