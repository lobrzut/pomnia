// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createToken } from '../../../packages/brain-core/src/admin/tokens.js'
import { loadConfig } from '../../../packages/brain-core/src/config/index.js'
import { createBrainServer, type BrainServer } from '../../../packages/brain-core/src/mcp/server.js'
import { freePort } from '../../../packages/brain-core/src/testing/freePort.js'
import { tokenFor } from '../../main/brainTokens.js'
import { pushStagedNotes } from './miniIngest.js'
import { createMcpToken } from './mcpTokens.js'
import { pushRemoteBehaviour } from './remoteBehaviour.js'
import { listRemotePrompts, listRemoteSkills } from '../../main/remoteSkills.js'
import { syncVaultToReplica } from './vaultSync.js'

/**
 * Mini's real split, against a brain-core that owns its vault.
 *
 * connectToken is an agent token. replicaToken is an admin token. The four
 * calls that used to follow the field — ingest, behaviour, vault sync, and
 * minting — must go out with the admin token and must not come back
 * write_needs_admin.
 */

const PORT = await freePort()
const BASE = `http://127.0.0.1:${PORT}`

let dir: string
let staging: string
let desktop: string
let server: BrainServer
let adminBearer = ''
let agentBearer = ''

const ownerSettings = () => ({ connectToken: agentBearer, replicaToken: adminBearer })

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pomnia-mini-routes-'))
  staging = join(dir, 'staging')
  desktop = join(dir, 'desktop')
  const serverVault = join(dir, 'server-vault')
  await mkdir(join(staging, 'distilled'), { recursive: true })
  await mkdir(join(desktop, 'distilled'), { recursive: true })
  await mkdir(join(serverVault, 'skills'), { recursive: true })
  await mkdir(join(serverVault, 'prompts'), { recursive: true })
  await writeFile(join(staging, 'distilled', 'note.md'), '# from mini\nA staged note.\n', 'utf8')
  await writeFile(join(desktop, 'distilled', 'desk.md'), '# desktop\nA vault note.\n', 'utf8')

  const tokensFile = join(dir, 'mcp-tokens.json')
  const admin = await createToken(tokensFile, { name: 'mini-admin', role: 'admin' })
  const agent = await createToken(tokensFile, { name: 'mini-agent', role: 'agent' })
  if (!admin.ok || !agent.ok) throw new Error('token creation failed')
  adminBearer = admin.token
  agentBearer = agent.token

  const config = await loadConfig(
    [
      // 0.0.0.0 turns bearer auth on. 127.0.0.1 is loopback and every
      // caller is treated as admin, which would hide write_needs_admin.
      '--host', '0.0.0.0',
      '--port', String(PORT),
      '--data-dir', dir,
      '--vault-root', serverVault,
      '--tokens-file', tokensFile,
      '--instance-label', 'mini-routes',
    ],
    {},
  )
  server = await createBrainServer(config)
  await server.start()
}, 60_000)

afterAll(async () => {
  await server?.stop().catch(() => {})
  // The server releases its files a moment after stop. A single rm races that.
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {})
})

describe('Mini with an agent field and a stored admin token', () => {
  it('selects admin for writes and agent for MCP', () => {
    const s = ownerSettings()
    expect(tokenFor('vault-write', s)).toBe(adminBearer)
    expect(tokenFor('admin', s)).toBe(adminBearer)
    expect(tokenFor('mcp', s)).toBe(agentBearer)
    expect(tokenFor('health', s)).toBe(agentBearer)
  })

  it('sends staged notes with the admin token', async () => {
    const r = await pushStagedNotes({
      stagingRoot: staging,
      target: BASE,
      adminToken: tokenFor('vault-write', ownerSettings()),
      staged: 1,
    })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.result.failed).toEqual([])
  }, 30_000)

  it('pushes behaviour with the admin token', async () => {
    const r = await pushRemoteBehaviour({
      brainUrl: BASE,
      adminToken: tokenFor('admin', ownerSettings()),
      next: { autoCheckpointEnabled: true, handshakeEnabled: true },
    })
    expect(r.ok).toBe(true)
  })

  it('syncs a vault with the admin token', async () => {
    const r = await syncVaultToReplica({
      vaultRoot: desktop,
      target: BASE,
      token: tokenFor('vault-write', ownerSettings()),
    })
    expect(r.failed).toEqual([])
    expect(r.uploaded).toBeGreaterThan(0)
  }, 30_000)

  it('lists skills and prompts with the admin token', async () => {
    const skills = await listRemoteSkills(BASE, tokenFor('admin', ownerSettings()))
    const prompts = await listRemotePrompts(BASE, tokenFor('admin', ownerSettings()))
    expect(skills).not.toMatchObject({ error: 'unauthorized' })
    expect(prompts).not.toMatchObject({ error: 'unauthorized' })
    expect('error' in skills).toBe(false)
    expect('error' in prompts).toBe(false)
  })

  it('mints an agent token with the admin token', async () => {
    const minted = await createMcpToken(BASE, 'mini-extra', {
      token: tokenFor('admin', ownerSettings()),
    })
    expect(minted.token).toBeTruthy()
    expect(minted.token).not.toBe(adminBearer)
  })

  it('does not select the agent token for those routes when that is all there is', () => {
    const agentOnly = { connectToken: agentBearer, connectIsAgent: true }
    expect(tokenFor('vault-write', agentOnly)).toBeUndefined()
    expect(tokenFor('admin', agentOnly)).toBeUndefined()
    expect(tokenFor('mcp', agentOnly)).toBe(agentBearer)
  })

  it('still refuses the agent token itself on a vault write', async () => {
    const err = await syncVaultToReplica({
      vaultRoot: desktop,
      target: BASE,
      token: agentBearer,
    }).catch((e: Error & { code?: string }) => e)
    expect((err as Error & { code?: string }).code).toBe('write_needs_admin')
  }, 30_000)
})
