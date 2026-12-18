import { afterEach, describe, expect, it, vi } from 'vitest'

import { createRemotePrompt, writeRemotePrompt } from './remoteSkills'

const token = 'test-admin-token'
const base = 'http://127.0.0.1:9'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createRemotePrompt', () => {
  it('posts only to the create door and surfaces a conflict', async () => {
    const calls: { url: string; body: unknown; authorization: string | null }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({
          url: String(url),
          body: JSON.parse(String(init.body)),
          authorization: new Headers(init.headers).get('authorization'),
        })
        return json(409, { error: 'conflict', detail: 'already exists: kept' })
      }),
    )

    const r = await createRemotePrompt('kept', '---\ndescription: \n---\n', base, token)

    expect(r).toEqual({ error: 'conflict', detail: 'already exists: kept' })
    expect(calls.map((c) => c.url)).toEqual([`${base}/admin/prompts/create`])
    expect(calls[0].body).toEqual({ name: 'kept', content: '---\ndescription: \n---\n' })
    expect(calls[0].authorization).toBe(`Bearer ${token}`)
    expect(JSON.stringify(calls)).not.toContain('/admin/prompts/write')
  })

  it('reports created only when the server says so', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { name: 'nowy', created: true })))
    expect(await createRemotePrompt('nowy', 'body\n', base, token)).toEqual({
      name: 'nowy',
      created: true,
    })
  })

  it('does not call the server without a token', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect(await createRemotePrompt('nowy', 'body\n', base, '  ')).toMatchObject({ error: 'no-token' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('writeRemotePrompt', () => {
  it('still posts edits to the write door', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(String(url))
        return json(200, { name: 'kept', unchanged: false, created: false })
      }),
    )
    const r = await writeRemotePrompt('kept', 'edited\n', base, token)
    expect(r).toEqual({ name: 'kept', unchanged: false, created: false })
    expect(urls).toEqual([`${base}/admin/prompts/write`])
  })

  it('reads a library not-found instead of calling the server old', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(404, { error: 'not-found', detail: 'missing' })),
    )
    expect(await writeRemotePrompt('missing', 'x\n', base, token)).toEqual({
      error: 'not-found',
      detail: 'missing',
    })
  })

  it('still treats a route the server does not have as an old server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(404, { error: 'not_found' })))
    expect(await createRemotePrompt('nowy', 'x\n', base, token)).toMatchObject({
      error: 'server-too-old',
    })
  })
})
