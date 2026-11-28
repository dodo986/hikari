import { create } from 'zustand'

export interface ConfirmRequest {
  title: string
  body: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
}

interface PendingConfirm extends ConfirmRequest {
  resolve: (accepted: boolean) => void
}

interface ConfirmStore {
  current: PendingConfirm | null
  open: (req: ConfirmRequest) => Promise<boolean>
  answer: (accepted: boolean) => void
}

export const useConfirmStore = create<ConfirmStore>((set, get) => ({
  current: null,
  open: (req) =>
    new Promise<boolean>((resolve) => {
      const existing = get().current
      if (existing) existing.resolve(false)
      set({ current: { ...req, resolve } })
    }),
  answer: (accepted) => {
    const active = get().current
    set({ current: null })
    active?.resolve(accepted)
  },
}))

export function requestConfirm(req: ConfirmRequest): Promise<boolean> {
  return useConfirmStore.getState().open(req)
}
