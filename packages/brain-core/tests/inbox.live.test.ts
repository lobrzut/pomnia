import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createToken } from '../src/admin/tokens.js'
import { loadConfig } from '../src/config/index.js'
import { createBrainServer, type BrainServer } from '../src/mcp/server.js'
import { freePort } from '../src/testing/freePort.js'

/**
 * Inbox against a listening brain-core.
 *
 * An agent token may append and may not accept. Accepting is what puts the
 * text where search_library walks. The embedder is not required for that
 * file to land.
 */

const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

let dir: string
let vault: string
let server: BrainServer
let agent = ''
let reviewer = ''

const http = (path: string, token: string, method = 'GET', body?: unknown) =>
  fetch(`${BASE}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

async function tool(name: string, args: unknown, token: string): Promise<{ status: number; text: string }> {
  const r = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  const text = await r.text()
  const line = text.split('\n').find((l) => l.startsWith('data:'))
  return { status: r.status, text: line ? line.slice(5).trim() : text }
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pomnia-inbox-live-'))
  vault = join(dir, 'vault')
  await mkdir(vault, { recursive: true })
  const tokensFile = join(dir, 'mcp-tokens.json')
  const bot = await createToken(tokensFile, { name: 'grok', role: 'agent' })
  const mini = await createToken(tokensFile, {
    name: 'mini',
    role: 'agent',
    scopes: ['mcp:read', 'inbox:review', 'notes:write'],
  })
  if (!bot.ok || !mini.ok) throw new Error('token creation failed')
  agent = bot.token
  reviewer = mini.token
  const config = await loadConfig(
    ['--host', '0.0.0.0', '--port', String(PORT), '--data-dir', dir, '--vault-root', vault, '--tokens-file', tokensFile],
    {},
  )
  server = await createBrainServer(config)
  await server.start()
}, 60_000)

afterAll(async () => {
  await server?.stop().catch(() => {})
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await rm(dir, { recursive: true, force: true })
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
})

describe('agent inbox on a live server', () => {
  it('lets an agent append, dedupes, and refuses that agent the accept route', async () => {
    const body = 'December work: the cloud agent finished the token split and nothing reached Pomnia.'
    const first = await tool('inbox_append', { title: 'December', body, source: 'grok-bot', tags: ['dec'] }, agent)
    expect(first.status).toBe(200)
    expect(first.text).toContain('\\"deduped\\":false')
    const again = await tool('inbox_append', { title: 'December', body, source: 'grok-bot' }, agent)
    expect(again.text).toContain('\\"deduped\\":true')

    const refused = await http('/admin/inbox/accept', agent, 'POST', { id: 'abcdef0123456789', dest: 'sessions' })
    expect(refused.status).toBe(403)
    expect(((await refused.json()) as { missing_scope?: string }).missing_scope).toBe('inbox:review')
  })

  it('accepts into sessions for a reviewer and leaves skills and USER.md alone', async () => {
    const listed = await http('/admin/inbox', reviewer)
    expect(listed.status).toBe(200)
    const items = ((await listed.json()) as { items: { id: string; title: string }[] }).items
    expect(items.length).toBeGreaterThan(0)
    const id = items[0]!.id
    const accepted = await http('/admin/inbox/accept', reviewer, 'POST', { id, dest: 'sessions' })
    expect(accepted.status).toBe(200)
    const saved = await readFile(join(vault, 'sessions', `inbox-${id}.md`), 'utf8')
    expect(saved).toContain('pomnia: inbox-accepted')
    expect(saved).toContain('December work')
    await expect(readFile(join(vault, 'USER.md'), 'utf8')).rejects.toThrow()
    await expect(readFile(join(vault, 'inbox', `${id}.md`), 'utf8')).rejects.toThrow()
  })

  it('discards a later item', async () => {
    const pushed = await tool(
      'inbox_append',
      { title: 'Scratch', body: 'Throw this away. It is still just data.', source: 'grok-bot' },
      agent,
    )
    expect(pushed.status).toBe(200)
    const id = /inbox\/([a-f0-9]{16})\.md/.exec(pushed.text)?.[1]
    expect(id).toBeTruthy()
    const dropped = await http('/admin/inbox/discard', reviewer, 'POST', { id })
    expect(dropped.status).toBe(200)
    await expect(readFile(join(vault, 'sessions', `inbox-${id}.md`), 'utf8')).rejects.toThrow()
  })

  it('refuses inbox_append when the token has no inbox:write', async () => {
    const r = await tool('inbox_append', { title: 'no', body: 'no', source: 'mini' }, reviewer)
    expect(r.status).toBe(403)
    expect(r.text).toContain('inbox:write')
  })
})
