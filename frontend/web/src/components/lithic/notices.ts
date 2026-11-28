import { create } from 'zustand'
import type { MineralTone } from '../../theme/palette'

export interface NoticeItem {
  id: string
  tone: MineralTone
  title: string
  detail?: string
  undoLabel?: string
  undo?: () => void | Promise<void>
  actionLabel?: string
  action?: () => void | Promise<void>
  durationMs: number
  createdAt: number
  paused: boolean
}

export interface NoticeInput {
  title: string
  detail?: string
  tone?: MineralTone
  undoLabel?: string
  undo?: () => void | Promise<void>
  actionLabel?: string
  action?: () => void | Promise<void>
  durationMs?: number
}

interface NoticeState {
  items: NoticeItem[]
  push: (input: NoticeInput) => string
  dismiss: (id: string) => void
  setPaused: (id: string, paused: boolean) => void
  triggerUndo: (id: string) => Promise<boolean>
  triggerAction: (id: string) => Promise<boolean>
  undoLatest: () => Promise<boolean>
  clear: () => void
}

const MAX_NOTICES = 3
let seq = 0

function nextId(): string {
  seq += 1
  return `notice-${Date.now()}-${seq}`
}

export const useNotices = create<NoticeState>((set, get) => ({
  items: [],
  push: (input) => {
    const id = nextId()
    const entry: NoticeItem = {
      id,
      tone: input.tone ?? 'idle',
      title: input.title,
      detail: input.detail,
      undoLabel: input.undoLabel,
      undo: input.undo,
      actionLabel: input.actionLabel,
      action: input.action,
      durationMs: input.durationMs ?? 5000,
      createdAt: Date.now(),
      paused: false,
    }
    set((state) => ({
      items: [...state.items, entry].slice(-MAX_NOTICES),
    }))
    return id
  },
  dismiss: (id) => {
    set((state) => ({
      items: state.items.filter((item) => item.id !== id),
    }))
  },
  setPaused: (id, paused) => {
    set((state) => ({
      items: state.items.map((item) => (item.id === id ? { ...item, paused } : item)),
    }))
  },
  triggerUndo: async (id) => {
    const target = get().items.find((item) => item.id === id)
    if (!target?.undo) return false
    get().dismiss(id)
    try {
      await target.undo()
      return true
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      get().push({
        tone: 'failed',
        title: target.title,
        detail,
        durationMs: 6000,
      })
      return false
    }
  },
  triggerAction: async (id) => {
    const target = get().items.find((item) => item.id === id)
    if (!target?.action) return false
    get().dismiss(id)
    try {
      await target.action()
      return true
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      get().push({
        tone: 'failed',
        title: target.title,
        detail,
        durationMs: 6000,
      })
      return false
    }
  },
  undoLatest: async () => {
    const items = get().items
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i]
      if (item?.undo) {
        return get().triggerUndo(item.id)
      }
    }
    return false
  },
  clear: () => set({ items: [] }),
}))

export function pushNotice(input: NoticeInput): string {
  return useNotices.getState().push(input)
}

export function dismissNotice(id: string): void {
  useNotices.getState().dismiss(id)
}

/** Triggers the newest undoable notice synchronously when possible so Ctrl+Z consumes the event. */
export function undoLatestNotice(): boolean {
  const items = useNotices.getState().items
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]
    if (item?.undo) {
      void useNotices.getState().triggerUndo(item.id)
      return true
    }
  }
  return false
}
