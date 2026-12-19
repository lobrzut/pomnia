// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { describe, expect, it, vi } from 'vitest'

import {
  acceptRemoteInbox,
  discardRemoteInbox,
  inboxListUnsupported,
  listRemoteInbox,
} from './remoteInbox.js'

const opts = { brainUrl: 'http://h:7865', token: 'btk_review' }

function reply(status: number, body: unknown = '') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return vi.fn(async () => new Response(text, { status })) as unknown as typeof fetch
}

describe('inboxListUnsupported', () => {
  it('is only GET /admin/inbox with HTTP 404', () => {
    expect(inboxListUnsupported('/admin/inbox', 'GET', 404)).toBe(true)
    expect(inboxListUnsupported('/admin/inbox', 'GET', 401)).toBe(false)
    expect(inboxListUnsupported('/admin/inbox', 'GET', 500)).toBe(false)
    expect(inboxListUnsupported('/admin/inbox/accept', 'POST', 404)).toBe(false)
    expect(inboxListUnsupported('/admin/inbox/discard', 'POST', 404)).toBe(false)
  })
})

describe('listRemoteInbox', () => {
  it('treats HTTP 404 on /admin/inbox as an older server, not a broken route', async () => {
    const r = await listRemoteInbox({ ...opts, fetchImpl: reply(404, { error: 'not_found' }) })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('server-too-old')
    }
  })

  it('keeps 401, 403 and 5xx as rejected, with the route detail when the body has none', async () => {
    for (const status of [401, 403, 500]) {
      const r = await listRemoteInbox({ ...opts, fetchImpl: reply(status) })
      expect(r.ok).toBe(false)
      if (!r.ok) {
        expect(r.reason).toBe('rejected')
        expect(r.detail).toBe(`/admin/inbox → ${status}`)
      }
    }
  })

  it('keeps a network failure as unreachable', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('fetch failed')
    }) as unknown as typeof fetch
    const r = await listRemoteInbox({ ...opts, fetchImpl })
    expect(r).toEqual({ ok: false, reason: 'unreachable', detail: 'fetch failed' })
  })

  it('returns the queue when the server supports the inbox', async () => {
    const items = [{ id: 'abc', title: 'Note', source: 'bot', token: 't', tags: [], created: 'now', bytes: 4 }]
    const r = await listRemoteInbox({ ...opts, fetchImpl: reply(200, { items }) })
    expect(r).toEqual({ ok: true, value: { items } })
  })
})

describe('acceptRemoteInbox and discardRemoteInbox', () => {
  it('keeps a missing item 404 as rejected, because the route exists', async () => {
    const missing = reply(404, { error: 'not_found', detail: 'no such item' })
    const accepted = await acceptRemoteInbox({
      ...opts,
      id: 'abcdef0123456789',
      dest: 'notes',
      fetchImpl: missing,
    })
    expect(accepted.ok).toBe(false)
    if (!accepted.ok) {
      expect(accepted.reason).toBe('rejected')
      expect(accepted.detail).toBe('no such item')
    }

    const discarded = await discardRemoteInbox({
      ...opts,
      id: 'abcdef0123456789',
      fetchImpl: reply(404, { error: 'not_found', detail: 'no such item' }),
    })
    expect(discarded.ok).toBe(false)
    if (!discarded.ok) expect(discarded.reason).toBe('rejected')
  })
})
