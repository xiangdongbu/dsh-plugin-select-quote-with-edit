/**
 * Host DOM contract helpers: composer geometry, submit gestures, selection
 * snapshot and clipboard. Every assumption about composer / transcript DOM
 * lives in this file.
 */

export const COMPOSER_CARD = '[data-composer-card]'

export function composerCardOf(node: Element | null): HTMLElement | null {
  const card = node?.closest(COMPOSER_CARD)
  return card instanceof HTMLElement ? card : null
}

/** Non-empty when the composer's own send gesture actually submits. */
export function willSubmit(card: HTMLElement, draft: string): boolean {
  return draft.trim().length > 0 || card.querySelector('img') !== null
}

/**
 * True for the Enter gestures the host submits: plain Enter, Ctrl+Enter, and
 * Meta+Enter. Shift+Enter inserts a newline; Alt, AltGraph, both modifiers
 * together, and IME composition are ignored.
 */
export function isSubmitKey(event: {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  isComposing: boolean
}): boolean {
  if (event.key !== 'Enter') return false
  if (event.shiftKey || event.altKey) return false
  if (event.ctrlKey && event.metaKey) return false
  if (event.isComposing) return false
  return true
}

/** Clipboard write with a textarea fallback for restricted contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  // The fallback selects the textarea content, which would destroy the
  // user's selection — save it and put it back afterwards.
  const selection = window.getSelection()
  const saved = selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', 'true')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    textarea.remove()
    return ok
  } catch {
    return false
  } finally {
    if (saved !== null && selection !== null) {
      selection.removeAllRanges()
      selection.addRange(saved)
    }
  }
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Copy with both flavors: `text/plain` carries the human-readable text,
 * `text/html` can carry an invisible payload (e.g. our quote-data comment)
 * for the plugin's own paste interceptor, without polluting what other apps
 * see. Falls back to selecting a hidden rich node so the legacy copy path
 * keeps the HTML flavor too.
 */
export async function copyRich(text: string, html: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem === 'function') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ])
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  const selection = window.getSelection()
  const saved =
    selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null
  try {
    const container = document.createElement('div')
    container.setAttribute('contenteditable', 'true')
    container.style.position = 'fixed'
    container.style.left = '-9999px'
    container.style.top = '0'
    container.innerHTML = html
    document.body.appendChild(container)
    const range = document.createRange()
    range.selectNodeContents(container)
    selection?.removeAllRanges()
    selection?.addRange(range)
    const ok = document.execCommand('copy')
    return ok
  } catch {
    return false
  } finally {
    if (saved !== null && selection !== null) {
      selection.removeAllRanges()
      selection.addRange(saved)
    }
  }
}
