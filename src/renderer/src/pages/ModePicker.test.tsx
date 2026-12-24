// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { invalidateUiLabelsCache, uiLabels } from '../lib/labels'
import { setUiLocaleCache } from '../lib/uiLocale'
import ModePicker from './ModePicker'

describe('first-launch mode picker', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    setUiLocaleCache('pl')
    invalidateUiLabelsCache()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    setUiLocaleCache('pl')
    invalidateUiLabelsCache()
  })

  it('renders the two calm choices in Polish', () => {
    act(() => {
      root.render(<ModePicker onChoose={() => {}} />)
    })
    const labels = uiLabels()
    expect(host.querySelector('[data-testid="mode-picker"]')).toBeTruthy()
    expect(host.textContent).toContain(labels.modePickerTitle)
    expect(host.textContent).toContain('Jak chcesz używać Pomnii?')
    expect(host.textContent).toContain(labels.modePickerFullTitle)
    expect(host.textContent).toContain(labels.modePickerMiniTitle)
    expect(host.textContent).toContain(labels.modePickerFullBody)
    expect(host.textContent).toContain('Lokalny skarbiec i wbudowany serwer na tym komputerze.')
    expect(host.textContent).toContain(labels.modePickerMiniBody)
    expect(host.textContent).not.toContain('Jak chcesz używać Pomnia?')
    expect(host.textContent).not.toContain('Lokalny vault')
  })

  it('renders the same choices in English', () => {
    setUiLocaleCache('en')
    invalidateUiLabelsCache()
    act(() => {
      root.render(<ModePicker onChoose={() => {}} />)
    })
    expect(host.textContent).toContain('How do you want to use Pomnia?')
    expect(host.textContent).toContain('Pomnia (Full / Local)')
    expect(host.textContent).toContain('Pomnia Mini (Client)')
  })

  it('does not continue until a mode is chosen, then reports that mode', async () => {
    const onChoose = vi.fn(async () => {})
    act(() => {
      root.render(<ModePicker onChoose={onChoose} />)
    })
    const continueBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(uiLabels().modePickerContinue),
    )
    expect(continueBtn).toBeTruthy()
    expect(continueBtn?.disabled).toBe(true)
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="mode-picker-mini"]')?.click()
    })
    expect(continueBtn?.disabled).toBe(false)
    await act(async () => {
      continueBtn?.click()
    })
    expect(onChoose).toHaveBeenCalledWith('mini')
  })
})
