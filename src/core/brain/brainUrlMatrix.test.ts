// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * One base URL, every caller.
 *
 * A pasted panel address (`…/admin`) used to become `/mcp` in the snippet,
 * `/admin/mcp` in the connect:status probe, and `/admin/healthz` in the first
 * HTTP check. These rows are the addresses people actually paste.
 */
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  brainActivityUrl,
  brainAdminUrl,
  brainBaseUrl,
  brainClientsUrl,
  brainHealthUrl,
  brainMcpUrl,
} from './brainTarget.js'
import { buildGenericSnippet } from './genericSnippet.js'
import { MCP_POMNIA_KEY, buildSnippet } from './snippet.js'
import { brainStatusEndpoints, pingBrain } from './status.js'

const BASE = 'http://host:7865'

const DRAFTS = [
  BASE,
  `${BASE}/`,
  `${BASE}//`,
  `  ${BASE}  `,
  `${BASE}/admin`,
  `${BASE}/admin/`,
  `${BASE}/mcp`,
  `${BASE}/mcp/`,
  `${BASE}/status`,
  `${BASE}/status/`,
  `${BASE}/admin/mcp`,
  `${BASE}/admin/mcp/`,
  `${BASE}/admin/status`,
  `${BASE}/mcp/status/`,
  `${BASE}/status/admin/`,
]

function snippetMcp(url: string): string {
  const s = buildSnippet('cursor', url, 'linux', '/home/a', undefined, 'remote')
  const full = JSON.parse(s.fullFileJson) as { mcpServers: Record<string, { url: string }> }
  return full.mcpServers[MCP_POMNIA_KEY].url
}

describe('brain URL normalisation is one function', () => {
  it.each(DRAFTS)('agrees on %s', (raw) => {
    const base = brainBaseUrl(raw)
    expect(base).toBe(BASE)
    const mcp = `${BASE}/mcp`
    const healthz = `${BASE}/healthz`
    const admin = `${BASE}/admin`
    const activity = `${BASE}/mcp/activity`
    const clients = `${BASE}/mcp/clients`

    expect(brainMcpUrl(raw)).toBe(mcp)
    expect(brainHealthUrl(raw)).toBe(healthz)
    expect(brainAdminUrl(raw)).toBe(admin)
    expect(brainActivityUrl(raw)).toBe(activity)
    expect(brainClientsUrl(raw)).toBe(clients)
    expect(buildGenericSnippet(raw).endpoint).toBe(mcp)
    expect(snippetMcp(raw)).toBe(mcp)

    const status = brainStatusEndpoints(raw)
    expect(status.base).toBe(base)
    expect(status.mcp).toBe(mcp)
    expect(status.healthz).toBe(healthz)
    expect(status.activity).toBe(activity)
    expect(status.stats).toBe(`${BASE}/stats`)
    expect(status.root).toBe(`${BASE}/`)
  })

  it('pings /healthz on the shared base, not /admin/healthz', async () => {
    const fetchMock = vi.fn(async (_url: string) => ({ ok: true, status: 200, json: async () => ({ ok: true }) }) as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)
    const ping = await pingBrain(`${BASE}/admin`)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/healthz`)
    expect(ping.url).toBe(`${BASE}/healthz`)
    expect(ping.reachable).toBe(true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('main process probes use the shared helpers, not a private strip', () => {
    const main = readFileSync(new URL('../../main/index.ts', import.meta.url), 'utf8')
    expect(main).toContain('brainMcpUrl(')
    expect(main).toContain('brainClientsUrl(')
    expect(main).toContain('pingBrain(base)')
    expect(main).not.toMatch(/replace\(\s*\/\\\/\(admin\|mcp\|status\)\$\/i/)
    expect(main).not.toMatch(/replace\(\s*\/\\\/mcp\$\//)
  })
})
