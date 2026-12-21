// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
// @vitest-environment happy-dom
/**
 * Mini's agent inbox card against an older brain-core.
 *
 * GET /admin/inbox 404s when the server has no such route. That used to land
 * as a yellow `/admin/inbox → 404`. Auth and server errors stay yellow.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { invalidateUiLabelsCache, uiLabels } from '../lib/labels'
import { setUiLocaleCache } from '../lib/uiLocale'
import MiniIngest from './MiniIngest'

const harness = vi.hoisted(() => {
  const inboxList = vi.fn()
  const api = {
    miniIngestState: vi.fn(async () => ({ staged: 0, bytes: 0, etaSeconds: null })),
    brainStatus: vi.fn(async () => ({ reachable: false, models: [], chatModel: '' })),
    onMiniIngestProgress: vi.fn(() => () => {}),
    inboxList,
    inboxAccept: vi.fn(async () => ({ ok: true })),
    inboxDiscard: vi.fn(async () => ({ ok: true })),
  }
  return { api, inboxList }
})

vi.mock('../lib/api', () => ({ api: harness.api }))

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  setUiLocaleCache('pl')
  invalidateUiLabelsCache()
  harness.inboxList.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  if (root) act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
  setUiLocaleCache('pl')
  invalidateUiLabelsCache()
})

async function renderIngest(): Promise<HTMLDivElement> {
  await act(async () => {
    root?.render(<MiniIngest />)
  })
  await act(async () => {
    await Promise.resolve()
  })
  return host!
}

describe('MiniIngest agent inbox', () => {
  it('shows a muted older-server status when listing is unsupported', async () => {
    harness.inboxList.mockResolvedValue({
      ok: false,
      reason: 'server-too-old',
      detail: '/admin/inbox → 404',
    })
    const page = await renderIngest()
    const labels = uiLabels()
    expect(page.textContent).toContain(labels.inboxNeedsNewerServer)
    expect(page.textContent).not.toContain('/admin/inbox → 404')
    expect(page.textContent).not.toContain(labels.inboxEmpty)
    const status = [...page.querySelectorAll('p')].find((el) => el.textContent === labels.inboxNeedsNewerServer)
    expect(status?.className).toContain('text-ink-faint')
    expect(status?.className).not.toContain('text-amber')
  })

  it('keeps the yellow error for a rejected inbox list', async () => {
    harness.inboxList.mockResolvedValue({
      ok: false,
      reason: 'rejected',
      detail: '/admin/inbox → 401',
    })
    const page = await renderIngest()
    expect(page.textContent).toContain('/admin/inbox → 401')
    expect(page.textContent).not.toContain(uiLabels().inboxNeedsNewerServer)
    const err = [...page.querySelectorAll('p')].find((el) => el.textContent === '/admin/inbox → 401')
    expect(err?.className).toContain('text-amber')
  })

  it('names the older-server status in English too', async () => {
    setUiLocaleCache('en')
    invalidateUiLabelsCache()
    harness.inboxList.mockResolvedValue({
      ok: false,
      reason: 'server-too-old',
      detail: '/admin/inbox → 404',
    })
    const page = await renderIngest()
    expect(page.textContent).toContain('Requires a newer server version')
    expect(page.textContent).not.toContain('/admin/inbox → 404')
  })
})
