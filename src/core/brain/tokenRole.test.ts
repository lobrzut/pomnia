import { describe, expect, it } from 'vitest'

import { probeTokenRole } from './tokenRole.js'

const reply = (status: number): typeof fetch =>
  (async () => new Response(status === 200 ? '{"tokens":[]}' : '', { status })) as unknown as typeof fetch

describe('probeTokenRole', () => {
  it('calls a token admin when the admin API accepts it', async () => {
    const r = await probeTokenRole({ baseUrl: 'http://b:7865', token: 'btk_x', fetchImpl: reply(200) })
    expect(r.role).toBe('admin')
  })

  it('calls it not-admin on 401 and 403', async () => {
    for (const status of [401, 403]) {
      const r = await probeTokenRole({ baseUrl: 'http://b:7865', token: 'btk_x', fetchImpl: reply(status) })
      expect(r.role).toBe('not-admin')
    }
  })

  it('does not read a missing admin API as proof of admin rights', async () => {
    // An older server has no /admin/tokens. Guessing 'admin' there would send
    // the token into a mint call that cannot work.
    const r = await probeTokenRole({ baseUrl: 'http://b:7865', token: 'btk_x', fetchImpl: reply(404) })
    expect(r.role).toBe('not-admin')
  })

  it('separates "cannot ask" from "not admin"', async () => {
    const boom = (async () => {
      throw new Error('fetch failed')
    }) as unknown as typeof fetch
    const r = await probeTokenRole({ baseUrl: 'http://b:7865', token: 'btk_x', fetchImpl: boom })
    expect(r.role).toBe('unreachable')
    expect(r.detail).toContain('fetch failed')
  })

  it('asks whoami first and falls back to the admin API when that is not a scope document', async () => {
    const seen: { url: string; auth: string }[] = []
    const spy = (async (url: string, init: RequestInit) => {
      seen.push({ url, auth: (init.headers as Record<string, string>).Authorization })
      return new Response('{"tokens":[]}', { status: 200 })
    }) as unknown as typeof fetch
    const r = await probeTokenRole({ baseUrl: 'http://b:7865/', token: ' btk_x ', fetchImpl: spy })
    expect(r.role).toBe('admin')
    expect(r.via).toBe('legacy')
    expect(seen).toEqual([
      { url: 'http://b:7865/mcp/whoami', auth: 'Bearer btk_x' },
      { url: 'http://b:7865/admin/tokens', auth: 'Bearer btk_x' },
    ])
  })

  it('reads scopes from whoami and does not call the admin API', async () => {
    const seen: string[] = []
    const spy = (async (url: string) => {
      seen.push(url)
      return new Response(JSON.stringify({ role: 'agent', scopes: ['mcp:read', 'vault:sync', 'notes:write'] }), {
        status: 200,
      })
    }) as unknown as typeof fetch
    const r = await probeTokenRole({ baseUrl: 'http://b:7865', token: 'btk_x', fetchImpl: spy })
    expect(r.role).toBe('scoped')
    expect(r.via).toBe('whoami')
    expect(seen).toEqual(['http://b:7865/mcp/whoami'])
  })

  it('treats a whoami token that can mint as admin', async () => {
    const spy = (async () =>
      new Response(JSON.stringify({ role: 'admin', scopes: ['tokens:admin', 'mcp:read'] }), {
        status: 200,
      })) as unknown as typeof fetch
    expect((await probeTokenRole({ baseUrl: 'http://b', token: 'btk_x', fetchImpl: spy })).role).toBe('admin')
  })

  it('treats an empty token as not-admin without calling anything', async () => {
    const explode = (() => {
      throw new Error('should not be called')
    }) as unknown as typeof fetch
    expect((await probeTokenRole({ baseUrl: 'http://b', token: '  ', fetchImpl: explode })).role).toBe('not-admin')
  })
})
