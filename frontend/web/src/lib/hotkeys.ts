import { useEffect } from 'react'
import { undoLatestNotice } from '../components/lithic/notices'
import { navigate } from '../router'

const typing = (target: EventTarget | null): boolean => {
  const node = target as HTMLElement | null
  if (!node) return false
  return node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.tagName === 'SELECT' || node.isContentEditable
}

function focusSearch(): boolean {
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="search"]'))
  const search = inputs.find((el) => el.offsetParent !== null) ?? inputs[0]
  if (!search) return false
  search.focus()
  search.select()
  return true
}

// Slash or Ctrl+K focuses search, Ctrl+Z undoes the latest change, Escape unwinds the stack.
export function useHotkeys(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const dialogOpen = document.querySelector('dialog[open]') !== null

      if ((event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey) && !event.altKey) {
        if (!dialogOpen && focusSearch()) event.preventDefault()
        return
      }

      if (
        (event.key === 'z' || event.key === 'Z') &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey
      ) {
        if (!dialogOpen && !typing(event.target) && undoLatestNotice()) event.preventDefault()
        return
      }

      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !typing(event.target)) {
        if (!dialogOpen && focusSearch()) event.preventDefault()
        return
      }

      if (event.key !== 'Escape') return
      if (dialogOpen) return
      if (document.querySelector('[data-l-popover-open="true"]')) return

      const active = document.activeElement
      if (active instanceof HTMLInputElement && active.type === 'search') {
        if (active.value === '') active.blur()
        return
      }

      if (typing(event.target)) return
      if (window.location.hash.includes('/game/')) navigate({ page: 'library' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
