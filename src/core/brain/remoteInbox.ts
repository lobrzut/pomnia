// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Review the agent inbox on a brain Mini does not embed.
 *
 * Listing, accepting and discarding need `inbox:review`. An agent token
 * cannot do this — that is the point of the queue. The scoped Mini token
 * carries `inbox:review` and not `inbox:write`.
 */

import { brainBaseUrl } from './brainTarget.js'

export interface RemoteInboxItem {
  id: string
  title: string
  source: string
  token: string
  tags: string[]
  created: string
  bytes: number
}

export type RemoteInboxResult<T> =
  | { ok: true; value: T }
  | {
      ok: false
      reason: 'no-url' | 'no-token' | 'rejected' | 'unreachable' | 'server-too-old'
      detail: string
    }

/**
 * Older brain-core builds have no `/admin/inbox` route, so listing 404s.
 * That is a missing feature, not a broken request. Accept and discard 404
 * when the item is gone, so those stay `rejected`.
 */
export function inboxListUnsupported(path: string, method: string, status: number): boolean {
  return path === '/admin/inbox' && method === 'GET' && status === 404
}

async function call<T>(opts: {
  brainUrl?: string
  token?: string
  path: string
  method: 'GET' | 'POST'
  body?: unknown
  fetchImpl?: typeof fetch
}): Promise<RemoteInboxResult<T>> {
  const url = (opts.brainUrl ?? '').trim()
  if (!url) return { ok: false, reason: 'no-url', detail: 'no remote brain configured' }
  const token = (opts.token ?? '').trim()
  if (!token) return { ok: false, reason: 'no-token', detail: 'inbox review needs the scoped Mini token' }
  const doFetch = opts.fetchImpl ?? fetch
  try {
    const r = await doFetch(`${brainBaseUrl(url)}${opts.path}`, {
      method: opts.method,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(8000),
    })
    const text = await r.text()
    let parsed: unknown = null
    try {
      parsed = text ? JSON.parse(text) : null
    } catch {
      parsed = null
    }
    if (!r.ok) {
      const detail =
        parsed && typeof parsed === 'object' && typeof (parsed as { detail?: unknown }).detail === 'string'
          ? (parsed as { detail: string }).detail
          : `${opts.path} → ${r.status}`
      if (inboxListUnsupported(opts.path, opts.method, r.status)) {
        return { ok: false, reason: 'server-too-old', detail }
      }
      return { ok: false, reason: 'rejected', detail }
    }
    return { ok: true, value: parsed as T }
  } catch (e) {
    return { ok: false, reason: 'unreachable', detail: (e as Error).message }
  }
}

export function listRemoteInbox(opts: { brainUrl?: string; token?: string; fetchImpl?: typeof fetch }) {
  return call<{ items: RemoteInboxItem[] }>({ ...opts, path: '/admin/inbox', method: 'GET' })
}

export function acceptRemoteInbox(opts: {
  brainUrl?: string
  token?: string
  id: string
  dest: 'notes' | 'sessions'
  fetchImpl?: typeof fetch
}) {
  return call<{ ok: true; path: string }>({
    brainUrl: opts.brainUrl,
    token: opts.token,
    fetchImpl: opts.fetchImpl,
    path: '/admin/inbox/accept',
    method: 'POST',
    body: { id: opts.id, dest: opts.dest },
  })
}

export function discardRemoteInbox(opts: { brainUrl?: string; token?: string; id: string; fetchImpl?: typeof fetch }) {
  return call<{ ok: true }>({
    brainUrl: opts.brainUrl,
    token: opts.token,
    fetchImpl: opts.fetchImpl,
    path: '/admin/inbox/discard',
    method: 'POST',
    body: { id: opts.id },
  })
}
