/**
 * The created-at caption, one format for the page and the composer's panel.
 *
 * Local time, minute precision: a note is a thought, not an event, and seconds
 * are one more thing to glance past.
 */

/** The one formatter; rebuilt only when the page reloads. */
const format = new Intl.DateTimeFormat(undefined, {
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
export function when(milliseconds) {
  return format.format(new Date(milliseconds))
}
