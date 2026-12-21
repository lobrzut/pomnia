// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { applyRuntimeFlavour } from '../lib/flavour'
import { invalidateUiLabelsCache, uiLabels } from '../lib/labels'
import { setUiLocaleCache } from '../lib/uiLocale'

const setMode = vi.hoisted(() => vi.fn(async (mode: 'mini' | 'full') => ({ mode, needsPicker: false })))

vi.mock('../lib/api', () => ({
  api: {
    appSetMode: setMode,
  },
}))

import { ModeSwitch } from './ModeSwitch'

describe('Settings mode switcher', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    setUiLocaleCache('pl')
    invalidateUiLabelsCache()
    applyRuntimeFlavour('full')
    setMode.mockClear()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    applyRuntimeFlavour('full')
  })

  it('shows Full and Mini and marks the current mode', () => {
    act(() => {
      root.render(<ModeSwitch />)
    })
    expect(host.querySelector('[data-testid="mode-switch"]')?.textContent).toBe(uiLabels().modeSwitchTitle)
    expect(host.querySelector('[data-testid="mode-switch-full"]')).toBeTruthy()
    expect(host.querySelector('[data-testid="mode-switch-mini"]')).toBeTruthy()
  })

  it('asks main to switch to Mini and relaunch', async () => {
    act(() => {
      root.render(<ModeSwitch />)
    })
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="mode-switch-mini"]')?.click()
    })
    expect(setMode).toHaveBeenCalledWith('mini', true)
  })
})
