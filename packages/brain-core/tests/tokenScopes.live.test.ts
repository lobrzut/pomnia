import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createToken } from '../src/admin/tokens.js'
import { loadConfig } from '../src/config/index.js'
import { createBrainServer, type BrainServer } from '../src/mcp/server.js'
import { MINI_TOKEN_SCOPES } from '../src/mcp/scopes.js'
import { freePort } from '../src/testing/freePort.js'

/**
 * Scopes against a brain-core that is actually listening.
 *
 * The unit tests decide which scope a route needs. This is the door: a real
 * HTTP request, a real token file, the same 401/403 a client will see.
 */

const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

let dir: string
let server: BrainServer
let adminToken = ''
let agentToken = ''
let miniToken = ''
let readOnlyToken = ''

const call = (path: string, token: string | undefined, method = 'GET', body?: unknown) =>
  fetch(`${BASE}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pomnia-scopes-'))
  const vault = join(dir, 'vault')
  await mkdir(join(vault, 'sessions'), { recursive: true })
  await writeFile(join(vault, 'sessions', 'a.md'), '# note\n', 'utf8')
  const tokensFile = join(dir, 'mcp-tokens.json')

  const admin = await createToken(tokensFile, { name: 'studio', role: 'admin' })
  const agent = await createToken(tokensFile, { name: 'bot', role: 'agent' })
  const mini = await createToken(tokensFile, { name: 'mini', role: 'agent', scopes: [...MINI_TOKEN_SCOPES] })
  const reader = await createToken(tokensFile, { name: 'reader', role: 'agent', scopes: ['mcp:read'] })
  if (!admin.ok || !agent.ok || !mini.ok || !reader.ok) throw new Error('token creation failed')
  adminToken = admin.token
  agentToken = agent.token
  miniToken = mini.token
  readOnlyToken = reader.token

  const raw = JSON.parse(await readFile(tokensFile, 'utf8')) as unknown[]
  raw.push({
    name: 'lapsed',
    token: 'btk_lapsed_scope_test',
    role: 'admin',
    created: '2020-01-01T00:00:00.000Z',
    expiresAt: '2020-06-01T00:00:00.000Z',
  })
  await writeFile(tokensFile, JSON.stringify(raw, null, 2), 'utf8')

  const config = await loadConfig(
    ['--host', '0.0.0.0', '--port', String(PORT), '--data-dir', dir, '--vault-root', vault, '--tokens-file', tokensFile],
    {},
  )
  server = await createBrainServer(config)
  await server.start()
}, 60_000)

afterAll(async () => {
  await server?.stop().catch(() => {})
  // sqlite releases the vault directory a moment after close. One retry covers
  // the window where rm sees a file the server has not dropped yet.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await rm(dir, { recursive: true, force: true })
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
})

describe('a live server enforces scopes', () => {
  it('advertises the feature on public /healthz', async () => {
    const body = (await (await fetch(`${BASE}/healthz`)).json()) as { features?: { tokenScopes?: boolean } }
    expect(body.features?.tokenScopes).toBe(true)
  })

  it('tells a token what it is, and does not hand the secret back', async () => {
    const r = await call('/mcp/whoami', miniToken)
    expect(r.status).toBe(200)
    const body = (await r.json()) as { role: string; scopes: string[]; features: { tokenScopes: boolean } }
    expect(body.role).toBe('agent')
    expect(body.scopes).toEqual([...MINI_TOKEN_SCOPES])
    expect(body.features.tokenScopes).toBe(true)
    expect(JSON.stringify(body)).not.toContain(miniToken)
  })

  it('answers 401 for an unknown token and for an expired one', async () => {
    expect((await call('/mcp/whoami', 'btk_no_such_token')).status).toBe(401)
    const expired = await call('/mcp/whoami', 'btk_lapsed_scope_test')
    expect(expired.status).toBe(401)
    const body = (await expired.json()) as { reason?: string }
    expect(body.reason).toBe('expired')
  })

  it('refuses an agent push with write_needs_admin and the missing scope', async () => {
    const r = await call('/sync/plan', agentToken, 'POST', { manifest: [] })
    expect(r.status).toBe(403)
    const body = (await r.json()) as { error?: string; missing_scope?: string }
    expect(body.error).toBe('write_needs_admin')
    expect(body.missing_scope).toBe('vault:sync')
  })

  it('lets the Mini token push, edit behaviour, and read skills — and not mint', async () => {
    expect((await call('/sync/plan', miniToken, 'POST', { manifest: [] })).status).toBe(200)
    expect((await call('/admin/behaviour', miniToken, 'GET')).status).toBe(200)
    expect((await call('/admin/skills', miniToken, 'POST', {})).status).toBe(200)
    expect((await call('/admin/prompts', miniToken, 'POST', {})).status).toBe(200)
    const mint = await call('/admin/tokens', miniToken, 'POST', { name: 'nope', role: 'agent' })
    expect(mint.status).toBe(403)
    expect(((await mint.json()) as { missing_scope?: string }).missing_scope).toBe('tokens:admin')
    const settings = await call('/admin/settings', miniToken, 'GET')
    expect(settings.status).toBe(403)
    expect(((await settings.json()) as { error?: string; missing_scope?: string }).error).toBe('missing_scope')
  })

  it('lets an admin list scopes and revoke a token it just created', async () => {
    const created = await call('/admin/tokens', adminToken, 'POST', {
      name: 'ci-job',
      role: 'agent',
      scopes: ['mcp:read'],
      expiresAt: '2027-01-01T00:00:00.000Z',
    })
    expect(created.status).toBe(201)
    const createdBody = (await created.json()) as { token: string; summary: { scopes: string[]; expiresAt: string } }
    expect(createdBody.summary.scopes).toEqual(['mcp:read'])
    expect(createdBody.summary.expiresAt).toBe('2027-01-01T00:00:00.000Z')
    const list = await call('/admin/tokens', adminToken)
    expect(list.status).toBe(200)
    const tokens = ((await list.json()) as { tokens: { name: string; scopes: string[]; lastUsed?: string }[] }).tokens
    const row = tokens.find((t) => t.name === 'ci-job')
    expect(row?.scopes).toEqual(['mcp:read'])
    expect((await call('/admin/tokens/ci-job', adminToken, 'DELETE')).status).toBe(200)
    expect(createdBody.token.startsWith('btk_')).toBe(true)
  })

  it('refuses a notes write from a read-only token at the HTTP layer', async () => {
    const r = await call('/mcp', readOnlyToken, 'POST', {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'save_conversation', arguments: {} },
    })
    expect(r.status).toBe(403)
    const body = (await r.json()) as { error?: string; missing_scope?: string }
    expect(body.error).toBe('missing_scope')
    expect(body.missing_scope).toBe('notes:write')
  })

  it('still lets that read-only token search (the call is not a 403)', async () => {
    const r = await call('/mcp', readOnlyToken, 'POST', {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'search_library', arguments: { query: 'note' } },
    })
    expect(r.status).not.toBe(403)
    expect(r.status).not.toBe(401)
  })
})
