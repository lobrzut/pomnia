// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { adminToken, adoptSettingsPatch, serverToken, tokenFor } from '../brainTokens.js'

/**
 * The install this is about: connectToken is an agent token, replicaToken is
 * the admin token. Admin routes that follow the field get write_needs_admin.
 */

const owner = { connectToken: 'btk_agent', replicaToken: 'btk_admin' }

describe('token for each use', () => {
  it('sends the admin token on admin routes and vault writes', () => {
    expect(tokenFor('admin', owner)).toBe('btk_admin')
    expect(tokenFor('vault-write', owner)).toBe('btk_admin')
    expect(tokenFor('admin', owner, 'btk_agent')).toBe('btk_admin')
    expect(tokenFor('vault-write', owner, 'btk_agent')).toBe('btk_admin')
  })

  it('sends the agent token on MCP and health', () => {
    expect(tokenFor('mcp', owner)).toBe('btk_agent')
    expect(tokenFor('health', owner)).toBe('btk_agent')
  })

  it('does not send a known agent token to an admin route when no admin token is stored', () => {
    const agentOnly = { connectToken: 'btk_agent', connectIsAgent: true }
    expect(tokenFor('admin', agentOnly)).toBeUndefined()
    expect(tokenFor('vault-write', agentOnly)).toBeUndefined()
    expect(tokenFor('mcp', agentOnly)).toBe('btk_agent')
  })

  it('still falls back to an unclassified field, which may be an admin paste', () => {
    expect(adminToken({ connectToken: 'btk_admin' })).toBe('btk_admin')
    expect(adminToken({ connectToken: '  btk_admin  ' })).toBe('btk_admin')
    expect(serverToken({ replicaToken: 'btk_admin' })).toBe('btk_admin')
  })
})

describe('adopt', () => {
  it('keeps an admin paste as admin and puts the minted agent token in the field', () => {
    expect(adoptSettingsPatch({ pasted: 'btk_admin', role: 'admin', mintedAgent: 'btk_agent' })).toEqual({
      replicaToken: 'btk_admin',
      connectToken: 'btk_agent',
      connectIsAgent: true,
      replicaIsScoped: false,
    })
  })

  it('stores the admin token even when minting the agent token fails, and leaves the field alone', () => {
    expect(adoptSettingsPatch({ pasted: 'btk_admin', role: 'admin' })).toEqual({
      replicaToken: 'btk_admin',
      connectIsAgent: false,
      replicaIsScoped: false,
    })
  })

  it('keeps a scoped mint and drops the admin paste', () => {
    expect(
      adoptSettingsPatch({
        pasted: 'btk_admin',
        role: 'admin',
        mintedAgent: 'btk_agent',
        mintedScoped: 'btk_mini',
      }),
    ).toEqual({
      replicaToken: 'btk_mini',
      replicaIsScoped: true,
      connectToken: 'btk_agent',
      connectIsAgent: true,
    })
    const kept = adoptSettingsPatch({ pasted: 'btk_admin', role: 'admin', mintedAgent: 'btk_agent' })
    expect(kept?.replicaToken).toBe('btk_admin')
  })

  it('stores a pasted scoped token without touching the agent field', () => {
    const patch = adoptSettingsPatch({ pasted: 'btk_mini', role: 'scoped' })
    expect(patch).toEqual({ replicaToken: 'btk_mini', replicaIsScoped: true })
    expect(patch).not.toHaveProperty('connectToken')
  })

  it('treats a non-admin paste as the field and does not touch the stored admin token', () => {
    const patch = adoptSettingsPatch({ pasted: 'btk_agent', role: 'not-admin' })
    expect(patch).toEqual({ connectToken: 'btk_agent', connectIsAgent: true })
    expect(patch).not.toHaveProperty('replicaToken')
  })

  it('writes nothing when the server could not be asked', () => {
    expect(adoptSettingsPatch({ pasted: 'btk_x', role: 'unreachable' })).toBeNull()
    expect(adoptSettingsPatch({ pasted: '  ', role: 'admin', mintedAgent: 'btk_agent' })).toBeNull()
  })
})

const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.ts'), 'utf8')
const code = main.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('call sites name the use', () => {
  it('does not send the field token to an admin or vault-write route', () => {
    expect(code).not.toMatch(/serverToken\(/)
    expect(code).not.toMatch(/adminToken:\s*serverToken\(/)
    expect(code).toMatch(/tokenFor\('vault-write'/)
    expect(code).toMatch(/tokenFor\('admin'/)
    expect(code).toMatch(/tokenFor\('mcp'\)/)
  })

  it('adopts through adoptSettingsPatch and mints with the pasted token', () => {
    const adopt = /'connect:tokenAdopt'[\s\S]*?\n  trustedHandle\(/.exec(code)?.[0] ?? ''
    expect(adopt).toMatch(/adoptSettingsPatch\(/)
    expect(adopt).toMatch(/token: clean/)
    expect(adopt).not.toMatch(/tokenFor\(/)
  })
})
