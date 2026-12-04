/**
 * The notes page's state: the list, one draft per note, and when a draft is
 * written back.
 *
 * Edits are optimistic — the textarea always shows what was typed — and only
 * the write is delayed. A blur writes at once, so leaving a note is never
 * "saved in a moment"; switching tabs or closing the page inside the delay can
 * only lose what was typed in the last half second.
 *
 * One note has one writer: saves for it run in turn and the loop sends whatever
 * the draft holds, so two writes cannot race for the same file. A failed write
 * keeps its text as the draft, so the next blur or keystroke tries again.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { callHost, readImageBase64 } from './notes-api.js'
import { noteCountChanged, setSessionCount } from './note-counts.js'
import { subscribeNoteListChanged } from './notes-events.js'

/** Quiet time after the last keystroke before a note is written. */
const SAVE_DELAY_MS = 500

/**
 * One page's notes.
 * @param {string} sessionId - the Session whose workspace holds them.
 * @returns {{
 *   notes: Array<object>, phase: string, error: string | undefined,
 *   add: (text: string) => Promise<object | undefined>, edit: (id: string, text: string) => void,
 *   flushNow: (id: string) => void, reload: () => Promise<void>,
 *   attach: (id: string, file: File) => Promise<object | undefined>, detach: (id: string, name: string) => Promise<void>,
 *   fail: (message: string) => void, remove: (id: string) => Promise<void>,
 * }} the page state and its actions.
 */
export function useNotes(sessionId) {
  /** @type {[Array<any>, Function]} */
  const [notes, setNotes] = useState([])
  /** `loading` | `ready` | `failed` */
  const [phase, setPhase] = useState('loading')
  const [error, setError] = useState(undefined)

  const alive = useRef(true)
  const timers = useRef(new Map())
  const drafts = useRef(new Map())
  /** A create is on the wire; see `add`. */
  const inFlight = useRef(false)
  /** Notes removed here; a flush still on the wire must not report for one. */
  const removed = useRef(new Set())
  /** The write already running per note id; a second flush joins it. */
  const writing = useRef(new Map())

  useEffect(() => {
    // Re-armed on mount, not only cleared on unmount: a development build's
    // double mount must not leave the page permanently unable to render.
    alive.current = true
    return () => {
      alive.current = false
      for (const timer of timers.current.values()) clearTimeout(timer)
      timers.current.clear()
    }
  }, [])

  const load = useCallback(async (quiet = false) => {
    // A quiet read keeps what is on screen: the list is about to be replaced by
    // a fuller one, not by a page that has to stop working first.
    if (!quiet) setPhase('loading')
    setError(undefined)
    try {
      const result = await callHost('list', { sessionId })
      if (!alive.current) return
      setNotes(result.notes.map((note) => {
        // A draft that never reached the Host outlives the list read: the note
        // keeps what was typed rather than what the disk holds.
        const draft = drafts.current.get(note.id)
        return draft === undefined
          ? { ...note, status: 'saved', error: undefined }
          : { ...note, text: draft, status: 'dirty', error: undefined }
      }))
      setPhase('ready')
      // The list just read is the authoritative count for this Session's row.
      setSessionCount(sessionId, result.notes.length)
    } catch (cause) {
      if (!alive.current) return
      setError(cause.message)
      setPhase('failed')
    }
  }, [sessionId])

  // A new Session starts from that Session's notes; the pending writes of the
  // previous one are dropped rather than saved under the wrong workspace.
  useEffect(() => {
    void load()
    const pending = timers.current
    return () => {
      for (const timer of pending.values()) clearTimeout(timer)
      pending.clear()
    }
  }, [load])

  // The stash button writes a note from the prompt composer, outside this page.
  // A page that stays mounted re-reads its own list rather than going on showing
  // one that is a note short.
  useEffect(() => subscribeNoteListChanged((changed) => {
    if (changed === sessionId) void load(true)
  }), [load, sessionId])

  // One note, one writer. The loop sends whatever the draft holds and looks
  // again, so a keystroke during a write is the next write rather than a
  // competing one: two saves of one note would let the older text settle last,
  // because the Host renames whichever temporary file it finishes with.
  const flush = useCallback(async (id) => {
    const running = writing.current.get(id)
    if (running !== undefined) return running
    const run = (async () => {
      for (;;) {
        const text = drafts.current.get(id)
        if (text === undefined) return
        drafts.current.delete(id)
        setNotes((list) => list.map((note) => (note.id === id ? { ...note, status: 'saving' } : note)))
        try {
          await callHost('save', { sessionId, id, text })
        } catch (cause) {
          if (!alive.current || removed.current.has(id)) return
          // The text never reached the disk, so it stays the draft: the next
          // blur or keystroke writes it again instead of losing the edit.
          if (!drafts.current.has(id)) drafts.current.set(id, text)
          setNotes((list) => list.map((note) => (
            note.id === id ? { ...note, status: 'error', error: cause.message } : note
          )))
          return
        }
        if (!alive.current || removed.current.has(id)) return
        if (drafts.current.has(id)) continue
        setNotes((list) => list.map((note) => (
          note.id === id ? { ...note, status: 'saved', error: undefined } : note
        )))
        return
      }
    })()
    writing.current.set(id, run)
    try {
      await run
    } finally {
      if (writing.current.get(id) === run) writing.current.delete(id)
    }
  }, [sessionId])

  const flushRef = useRef(flush)
  flushRef.current = flush

  const scheduleRef = useRef(() => {})
  scheduleRef.current = (id) => {
    const existing = timers.current.get(id)
    if (existing !== undefined) clearTimeout(existing)
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id)
      void flushRef.current(id)
    }, SAVE_DELAY_MS))
  }

  const edit = useCallback((id, text) => {
    drafts.current.set(id, text)
    setNotes((list) => list.map((note) => (
      note.id === id ? { ...note, text, status: 'dirty', error: undefined } : note
    )))
    scheduleRef.current(id)
  }, [])

  const flushNow = useCallback((id) => {
    const timer = timers.current.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
    void flushRef.current(id)
  }, [])

  /**
   * Create one note from the composer's text.
   *
   * The text travels with the create, so a note is never written twice: the
   * file appears with its content already in it.
   * @param {string} text - the note's opening text.
   * @returns {Promise<{ id: string, text: string, createdAt: number } | undefined>}
   *   the created note, or undefined when the Host refused.
   */
  const add = useCallback(async (text) => {
    // A create already in flight owns the next note; a second submit must not
    // start a competing one.
    if (inFlight.current) return undefined
    inFlight.current = true
    try {
      const { note } = await callHost('create', { sessionId, text })
      if (!alive.current) return undefined
      setError(undefined)
      setNotes((list) => [...list, { ...note, status: 'saved', error: undefined }])
      noteCountChanged(sessionId, 1)
      return note
    } catch (cause) {
      if (alive.current) setError(cause.message)
      return undefined
    } finally {
      inFlight.current = false
    }
  }, [sessionId])

  /**
   * Remove one note on the Host, then from the page.
   *
   * The local record leaves only after the Host confirms: a refused delete must
   * leave the note visibly in place rather than hide a file that still exists.
   * @param {string} id - note identity.
   */
  const remove = useCallback(async (id) => {
    const timer = timers.current.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
    drafts.current.delete(id)
    // A save already on the wire has to land first: its rename would otherwise
    // put the file back after the Host had removed it.
    await writing.current.get(id)?.catch(() => {})
    drafts.current.delete(id)
    try {
      await callHost('delete', { sessionId, id })
    } catch (cause) {
      if (alive.current) setError(cause.message)
      return
    }
    if (!alive.current) return
    // Nothing may write this note again: keep a late flush from reporting for it.
    removed.current.add(id)
    drafts.current.delete(id)
    setNotes((list) => list.filter((note) => note.id !== id))
    setError(undefined)
    noteCountChanged(sessionId, -1)
  }, [sessionId])

  /**
   * Surface one failure the page raised itself — a refused clipboard write has
   * no Host route behind it.
   * @param {string} message - what to show.
   */
  const fail = useCallback((message) => {
    if (alive.current) setError(message)
  }, [])

  /**
   * Add one image to a note on the Host, then to the page.
   *
   * An image is not part of the note's text, so it has its own write: the text
   * may be mid-save in the same moment and neither waits for the other. The
   * thumbnail appears only once the file exists, so what the page shows is
   * always a file the Host can also serve back.
   * @param {string} id - note identity.
   * @param {File} file - the image the user pasted or picked.
   * @returns {Promise<{ name: string, path: string } | undefined>} the stored
   *   image, or undefined when the Host refused it.
   */
  const attach = useCallback(async (id, file) => {
    let data
    try {
      data = await readImageBase64(file)
    } catch (cause) {
      if (alive.current) setError(cause instanceof Error ? cause.message : String(cause))
      return undefined
    }

    try {
      const { image } = await callHost('attach', { sessionId, id, data })
      if (!alive.current) return undefined
      setError(undefined)
      setNotes((list) => list.map((note) => (
        note.id === id ? { ...note, images: [...note.images, image] } : note
      )))
      return image
    } catch (cause) {
      if (alive.current) setError(cause.message)
      return undefined
    }
  }, [sessionId])

  /**
   * Remove one image from a note, locally only after the Host confirms.
   * @param {string} id - note identity.
   * @param {string} name - image file name.
   */
  const detach = useCallback(async (id, name) => {
    try {
      await callHost('detach', { sessionId, id, name })
    } catch (cause) {
      if (alive.current) setError(cause.message)
      return
    }
    if (!alive.current) return
    setError(undefined)
    setNotes((list) => list.map((note) => (
      note.id === id ? { ...note, images: note.images.filter((image) => image.name !== name) } : note
    )))
  }, [sessionId])

  return { notes, phase, error, add, edit, flushNow, remove, fail, reload: load, attach, detach }
}
