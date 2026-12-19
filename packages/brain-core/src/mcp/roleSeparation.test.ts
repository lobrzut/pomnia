// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * MCP, admin, and vault-write are three different rights.
 *
 * An agent token may call /mcp. It may not call /admin or push the vault
 * this server owns. A missing or unknown token may not call any of them.
 * The tokens below are created by the same helper the server uses; the test
 * watches the logger so a refusal cannot be "successful" by printing them.
 */
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createToken } from '../admin/tokens.js'
import { loadConfig } from '../config/index.js'
import { freePort } from '../testing/freePort.js'
import { createBrainServer, type BrainServer } from './server.js'

const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

let dir: string
let server: BrainServer
let agentToken = ''
let adminToken = ''
const logs: string[] = []
const orig = {
  log: console.log,
  warn: console.warn,
  error: console.error,
}

function capture(args: unknown[]): void {
  logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
}

beforeAll(async () => {
  console.log = (...a: unknown[]) => capture(a)
  console.warn = (...a: unknown[]) => capture(a)
  console.error = (...a: unknown[]) => capture(a)

  dir = await mkdtemp(join(tmpdir(), 'pomnia-roles-http-'))
  const vault = join(dir, 'vault')
  await mkdir(vault, { recursive: true })
  const tokensFile = join(dir, 'mcp-tokens.json')
  const agent = await createToken(tokensFile, { name: 'role-agent', role: 'agent' })
  const admin = await createToken(tokensFile, { name: 'role-admin', role: 'admin' })
  if (!agent.ok || !admin.ok) throw new Error('token creation failed')
  agentToken = agent.token
  adminToken = admin.token

  const config = await loadConfig(
    [
      '--host', '0.0.0.0',
      '--port', String(PORT),
      '--data-dir', dir,
      '--vault-root', vault,
      '--tokens-file', tokensFile,
      '--instance-label', 'role-separation',
    ],
    {},
  )
  server = await createBrainServer(config)
  await server.start()
}, 60_000)

afterAll(async () => {
  await server?.stop().catch(() => {})
  console.log = orig.log
  console.warn = orig.warn
  console.error = orig.error
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {})
})

async function call(
  path: string,
  token: string | undefined,
  body?: string,
): Promise<{ status: number; body: string }> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    headers.accept = 'application/json, text/event-stream'
  }
  if (token) headers.authorization = `Bearer ${token}`
  const r = await fetch(`${BASE}${path}`, { method: body !== undefined ? 'POST' : 'GET', headers, body })
  return { status: r.status, body: await r.text() }
}

const mcpInit = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'role-separation', version: '0' },
  },
})

describe('token roles on a brain this server owns', () => {
  it('is writable, so a vault push is an admin act', async () => {
    const health = await call('/healthz', undefined)
    expect(health.status).toBe(200)
    expect(JSON.parse(health.body).writable).toBe(true)
  })

  it('lets an agent token speak MCP and refuses a missing or wrong one', async () => {
    const agent = await call('/mcp', agentToken, mcpInit)
    const admin = await call('/mcp', adminToken, mcpInit)
    const missing = await call('/mcp', undefined, mcpInit)
    const wrong = await call('/mcp', 'btk_wrong_CANARY_not_a_token', mcpInit)
    expect(agent.status).not.toBe(401)
    expect(agent.status).not.toBe(403)
    expect(admin.status).not.toBe(401)
    expect(admin.status).not.toBe(403)
    expect(missing.status).toBe(401)
    expect(wrong.status).toBe(401)
    expect(missing.body).not.toContain(agentToken)
    expect(wrong.body).not.toContain(adminToken)
    expect(wrong.body).not.toContain('btk_wrong_CANARY_not_a_token')
  })

  it('lets only an admin token onto /admin', async () => {
    const agent = await call('/admin/tokens', agentToken)
    const admin = await call('/admin/tokens', adminToken)
    const missing = await call('/admin/tokens', undefined)
    const wrong = await call('/admin/tokens', 'btk_wrong_CANARY_not_a_token')
    expect(agent.status).toBe(403)
    expect(admin.status).toBe(200)
    expect(missing.status).toBe(401)
    expect(wrong.status).toBe(401)
    // Scope checks replaced the old admin-role gate. An agent token is still
    // refused; the body now names the missing grant instead of `forbidden`.
    expect(agent.body).toContain('missing_scope')
    expect(agent.body).toContain('tokens:admin')
    expect(agent.body).not.toContain(agentToken)
    expect(missing.body).not.toContain(adminToken)
  })

  it('lets only an admin token push the vault', async () => {
    const plan = JSON.stringify({ manifest: [] })
    const agent = await call('/sync/plan', agentToken, plan)
    const admin = await call('/sync/plan', adminToken, plan)
    const missing = await call('/sync/plan', undefined, plan)
    const wrong = await call('/sync/plan', 'btk_wrong_CANARY_not_a_token', plan)
    expect(agent.status).toBe(403)
    expect(agent.body).toContain('write_needs_admin')
    expect(admin.status).not.toBe(401)
    expect(admin.status).not.toBe(403)
    expect(missing.status).toBe(401)
    expect(wrong.status).toBe(401)
    expect(agent.body).not.toContain(agentToken)
    expect(agent.body).not.toContain(adminToken)
  })

  it('does not write either token into the logger', () => {
    const text = logs.join('\n')
    expect(text).not.toContain(agentToken)
    expect(text).not.toContain(adminToken)
    expect(text).not.toContain('btk_wrong_CANARY_not_a_token')
  })
})
