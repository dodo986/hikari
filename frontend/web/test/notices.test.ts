import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissNotice, pushNotice, undoLatestNotice, useNotices } from '../src/components/lithic/notices'

describe('notices & undo stack', () => {
  beforeEach(() => {
    useNotices.getState().clear()
  })

  it('caps active placards at three entries keeping newest', () => {
    pushNotice({ title: 'First' })
    pushNotice({ title: 'Second' })
    pushNotice({ title: 'Third' })
    pushNotice({ title: 'Fourth' })

    const titles = useNotices.getState().items.map((i) => i.title)
    expect(titles).toEqual(['Second', 'Third', 'Fourth'])
  })

  it('undoes the latest undoable notice cleanly and dismisses it', async () => {
    const undoA = vi.fn()
    const undoB = vi.fn()

    pushNotice({ title: 'First change', undo: undoA })
    pushNotice({ title: 'Second change', undo: undoB })
    pushNotice({ title: 'Informational only' })

    expect(undoLatestNotice()).toBe(true)
    await Promise.resolve()

    expect(undoB).toHaveBeenCalledOnce()
    expect(undoA).not.toHaveBeenCalled()
    expect(useNotices.getState().items.map((i) => i.title)).toEqual(['First change', 'Informational only'])
  })

  it('allows explicit dismissal and reports false when stack has no undo', () => {
    const id = pushNotice({ title: 'Note' })
    expect(undoLatestNotice()).toBe(false)
    dismissNotice(id)
    expect(useNotices.getState().items).toHaveLength(0)
  })

  it('keeps non-undo action notices separate from Ctrl+Z undo', async () => {
    const undoChange = vi.fn()
    const openSettings = vi.fn()

    pushNotice({ title: 'Edited setting', undo: undoChange })
    const updateId = pushNotice({
      title: 'Update available',
      actionLabel: 'Settings',
      action: openSettings,
      durationMs: 0,
    })

    expect(undoLatestNotice()).toBe(true)
    await Promise.resolve()

    expect(undoChange).toHaveBeenCalledOnce()
    expect(openSettings).not.toHaveBeenCalled()
    expect(useNotices.getState().items.map((i) => i.title)).toEqual(['Update available'])

    await useNotices.getState().triggerAction(updateId)
    expect(openSettings).toHaveBeenCalledOnce()
    expect(useNotices.getState().items).toHaveLength(0)
  })
})
