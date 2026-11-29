/**
 * This plugin's stylesheet, injected once however many surfaces ask for it.
 *
 * The notes page and the prompt composer's stash button share it: the button
 * lives outside the page, and a profile where the page never opens still draws
 * it the same way.
 *
 * Class names all start with `dsh-notes-` so the rules cannot reach another
 * plugin's markup, and every colour and radius is a `--dsw-*` token, so the
 * light and dark themes are followed without a second palette.
 *
 * The notes are one grouped surface, not a stack of separate cards: the same
 * construction the settings and permission panels use (a 0.5px `border-l3`
 * rule at `radius-md`, one `border-top` between rows). Separate floating cards
 * read as loose slips on the light theme, where `bg-base` and `bg-layer-1` are
 * the same colour and only a 12% hairline marks an edge.
 */
import { useEffect } from 'react'

/** The element id that keeps a second mount from injecting a second copy. */
const STYLE_ID = 'dsh-notes-styles'

/** Pages currently mounted; the sheet goes when the last one leaves. */
let mounted = 0

const CSS = `
.dsh-notes-page {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}
.dsh-notes-page-header {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  box-sizing: border-box;
  height: 38px;
  padding: 0 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-notes-scope {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-notes-loading {
  margin: 0;
  padding: 12px 16px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.dsh-notes-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px 16px 16px;
  overflow: auto;
  scrollbar-gutter: stable;
}
.dsh-notes-card {
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
}
.dsh-notes-composer {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  box-sizing: border-box;
  padding: 8px 8px 8px 14px;
  border-top: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-notes-composer-input {
  /* border-box is load-bearing: the height above comes from the measured
     scrollHeight, which counts the padding. With content-box the first write
     added that 8px of padding on top of the measured height — one visible
     jump, and then it stayed there. */
  box-sizing: border-box;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 28px;
  max-height: 120px;
  margin: 0;
  padding: 5px 0;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  background: transparent;
  border: 0;
  outline: none;
  resize: none;
}
.dsh-notes-composer-input::placeholder {
  color: var(--dsw-alias-label-tertiary);
}
/* 「添加」 follows the platform's small control — 28px tall, 12px text, 8px
   corners, filled primary. A disabled control keeps its shape and drops to 40%,
   as every other button does. */
.dsh-notes-composer-add {
  flex: none;
  box-sizing: border-box;
  height: 28px;
  padding: 0 10px;
  color: var(--dsw-alias-label-primary-foreground);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  background: var(--dsw-alias-button-primary-fill);
  border: 0;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-notes-composer-add:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
@media (hover: hover) {
  .dsh-notes-composer-add:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
}
.dsh-notes-composer-add:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

/* The notes control in the prompt composer's tool row. It copies the row's own
   attachment button — 32px round, the selector fill — so it reads as one more
   control in that row rather than as an addition to it. Red once a write was
   refused, with the message as its title. */
.dsh-notes-stash {
  display: grid;
  place-items: center;
  flex: none;
  box-sizing: border-box;
  width: 32px;
  height: 32px;
  padding: 0;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-specific-selector);
  border: none;
  border-radius: 999px;
  cursor: pointer;
}
.dsh-notes-stash:disabled {
  cursor: default;
  opacity: 0.5;
}
.dsh-notes-stash[data-state='failed'] {
  color: var(--dsw-alias-state-error-primary);
}
@media (hover: hover) {
  .dsh-notes-stash:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover-solid);
  }
}
.dsh-notes-stash:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

/* The panel that button opens. It borrows the menu material (fill plus backdrop
   filter) so it reads as one of the app's menus, and keeps its own hairline so
   an edge stays visible where the composer's backdrop does not reach. */
.dsh-notes-panel {
  position: fixed;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 320px;
  max-height: min(360px, calc(100vh - 120px));
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-base));
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-lg);
  box-shadow: 0 10px 36px rgba(0, 0, 0, 0.18);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
}
.dsh-notes-panel-head {
  flex: none;
  padding: 9px 14px 5px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-notes-panel-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}
.dsh-notes-panel-list {
  margin: 0;
  padding: 0 6px 6px;
  list-style: none;
}
.dsh-notes-panel-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  box-sizing: border-box;
  width: 100%;
  padding: 6px 8px;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-notes-panel-item:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -1px;
}
@media (hover: hover) {
  .dsh-notes-panel-item:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-notes-panel-stamp {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 15px;
}
.dsh-notes-panel-text {
  overflow: hidden;
  line-height: 17px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-notes-panel-foot {
  flex: none;
  padding: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-notes-panel-stash {
  box-sizing: border-box;
  width: 100%;
  height: 30px;
  padding: 0 10px;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  background: transparent;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l3);
  cursor: pointer;
}
.dsh-notes-panel-stash:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
  opacity: 0.5;
}
@media (hover: hover) {
  .dsh-notes-panel-stash:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-notes-panel-stash:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.dsh-notes-panel-error {
  margin: 0;
  padding: 8px 14px;
  color: var(--dsw-alias-state-error-primary);
  line-height: 17px;
}
.dsh-notes-panel-empty {
  margin: 0;
  padding: 8px 14px 12px;
  color: var(--dsw-alias-label-tertiary);
  line-height: 17px;
}
.dsh-notes-banner {
  margin: 0;
  padding: 8px 14px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
}
.dsh-notes-note {
  margin: 0;
  padding: 12px 14px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 1.6;
}
.dsh-notes-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px 14px;
}
.dsh-notes-block + .dsh-notes-block {
  border-top: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-notes-block:focus-within {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, transparent);
}
@media (hover: hover) {
  .dsh-notes-block:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .dsh-notes-block:hover:focus-within {
    background: color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, transparent);
  }
}
.dsh-notes-meta {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
.dsh-notes-stamp {
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-notes-status[data-state='error'] {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-notes-actions {
  display: flex;
  flex: none;
  gap: 2px;
  align-items: center;
}
.dsh-notes-copy,
.dsh-notes-insert,
.dsh-notes-remove,
.dsh-notes-image-add {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 20px;
  height: 20px;
  padding: 0;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 11px;
  white-space: nowrap;
  background: transparent;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
  opacity: 0;
  transition: opacity 100ms ease;
}
.dsh-notes-block:hover .dsh-notes-copy,
.dsh-notes-block:hover .dsh-notes-insert,
.dsh-notes-block:hover .dsh-notes-remove,
.dsh-notes-block:hover .dsh-notes-image-add,
.dsh-notes-block:focus-within .dsh-notes-copy,
.dsh-notes-block:focus-within .dsh-notes-insert,
.dsh-notes-block:focus-within .dsh-notes-remove,
.dsh-notes-block:focus-within .dsh-notes-image-add,
.dsh-notes-copy:focus-visible,
.dsh-notes-insert:focus-visible,
.dsh-notes-remove:focus-visible,
.dsh-notes-image-add:focus-visible {
  opacity: 1;
}
.dsh-notes-copy:hover:not(:disabled),
.dsh-notes-insert:hover:not(:disabled),
.dsh-notes-remove:hover,
.dsh-notes-image-add:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.dsh-notes-copy[data-copied='true'],
.dsh-notes-insert[data-inserted='true'] {
  color: var(--dsw-alias-state-success-primary);
}
.dsh-notes-copy:disabled,
.dsh-notes-insert:disabled {
  cursor: default;
}
.dsh-notes-block:hover .dsh-notes-copy:disabled,
.dsh-notes-block:hover .dsh-notes-insert:disabled,
.dsh-notes-block:focus-within .dsh-notes-copy:disabled,
.dsh-notes-block:focus-within .dsh-notes-insert:disabled {
  opacity: 0.35;
}
.dsh-notes-remove:hover {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-notes-remove[data-confirming='true'] {
  padding: 0 8px;
  color: var(--dsw-static-neutral-00);
  background: var(--dsw-alias-state-error-primary);
}
.dsh-notes-remove[data-confirming='true']:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 85%, var(--dsw-static-neutral-00));
}
@media (hover: none) {
  .dsh-notes-copy,
  .dsh-notes-insert,
  .dsh-notes-remove,
  .dsh-notes-image-add {
    opacity: 1;
  }
}
.dsh-notes-area {
  display: block;
  width: 100%;
  min-height: 22px;
  padding: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  line-height: 1.6;
  background: transparent;
  border: 0;
  outline: none;
  resize: none;
}
.dsh-notes-area::placeholder {
  color: var(--dsw-alias-label-tertiary);
}
.dsh-notes-images {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}
.dsh-notes-image {
  position: relative;
  display: block;
  flex: none;
}
.dsh-notes-image-open {
  display: block;
  padding: 0;
  overflow: hidden;
  line-height: 0;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 6px;
  cursor: zoom-in;
}
.dsh-notes-image-open img {
  display: block;
  width: auto;
  max-width: 148px;
  max-height: 96px;
}
.dsh-notes-image-open:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.dsh-notes-image-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 16px;
  height: 16px;
  padding: 0;
  color: var(--dsw-static-neutral-00);
  background: var(--dsw-alias-label-secondary);
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  opacity: 0;
  transition: opacity 100ms ease;
}
.dsh-notes-block:hover .dsh-notes-image-remove,
.dsh-notes-block:focus-within .dsh-notes-image-remove,
.dsh-notes-image-remove:focus-visible {
  opacity: 1;
}
.dsh-notes-image-remove:hover {
  background: var(--dsw-alias-state-error-primary);
}
.dsh-notes-image-pending {
  /* The same box as a thumbnail, so the row does not jump when the file lands. */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 148px;
  height: 96px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  border: 0.5px dashed var(--dsw-alias-border-l3);
  border-radius: 6px;
}
@media (hover: none) {
  .dsh-notes-image-remove {
    opacity: 1;
  }
}
.dsh-notes-viewer {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 32px;
  background: rgba(0, 0, 0, 0.72);
  cursor: zoom-out;
}
.dsh-notes-viewer-image {
  max-width: 100%;
  max-height: 100%;
  border-radius: 4px;
  object-fit: contain;
  cursor: default;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
}
.dsh-notes-failure {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
}
.dsh-notes-failure-title {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
}
.dsh-notes-failure-text {
  margin: 0;
  max-width: 30em;
  font-size: 12px;
  line-height: 1.6;
}
.dsh-notes-retry {
  padding: 4px 12px;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
}
.dsh-notes-retry:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
`

/** Inject the stylesheet for the lifetime of the page. */
export function useNotesStyles() {
  useEffect(() => {
    mounted += 1
    if (document.getElementById(STYLE_ID) === null) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.append(style)
    }
    return () => {
      mounted -= 1
      if (mounted > 0) return
      document.getElementById(STYLE_ID)?.remove()
    }
  }, [])
}
