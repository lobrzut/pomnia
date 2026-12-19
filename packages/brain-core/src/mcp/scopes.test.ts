import { describe, expect, it } from 'vitest'

import {
  ADMIN_DEFAULT_SCOPES,
  AGENT_DEFAULT_SCOPES,
  MINI_TOKEN_SCOPES,
  effectiveScopes,
  isExpired,
  parseExpiresAt,
  scopeForRoute,
  validateScopes,
} from './scopes.js'

describe('effective scopes', () => {
  it('gives a legacy admin every scope and a legacy agent the MCP writes it already had', () => {
    expect(effectiveScopes('admin', undefined)).toEqual([...ADMIN_DEFAULT_SCOPES])
    expect(effectiveScopes('agent', undefined)).toEqual([...AGENT_DEFAULT_SCOPES])
  })

  it('treats an explicit list as exact, and drops names it does not know', () => {
    expect(effectiveScopes('admin', ['mcp:read', 'not-a-scope', 'mcp:read'])).toEqual(['mcp:read'])
  })

  it('does not fall back to the role when the scopes field is corrupt', () => {
    expect(effectiveScopes('admin', 'all')).toEqual([])
  })

  it('keeps Mini off tokens:admin and gives it inbox review, not inbox append', () => {
    expect(MINI_TOKEN_SCOPES).not.toContain('tokens:admin')
    expect(MINI_TOKEN_SCOPES).not.toContain('inbox:write')
    expect(MINI_TOKEN_SCOPES).toContain('inbox:review')
  })
})

describe('expiry', () => {
  const now = Date.parse('2026-12-14T12:00:00.000Z')

  it('rejects a past or unparseable expiry at create time', () => {
    expect(parseExpiresAt('2020-01-01T00:00:00.000Z', now).ok).toBe(false)
    expect(parseExpiresAt('yesterday', now).ok).toBe(false)
    expect(parseExpiresAt(42, now).ok).toBe(false)
  })

  it('stores a future expiry as ISO', () => {
    const r = parseExpiresAt('2027-01-01T00:00:00.000Z', now)
    expect(r).toEqual({ ok: true, expiresAt: '2027-01-01T00:00:00.000Z' })
  })

  it('treats a stored unparseable expiry as expired', () => {
    expect(isExpired('nope', now)).toBe(true)
    expect(isExpired(undefined, now)).toBe(false)
    expect(isExpired('2027-01-01T00:00:00.000Z', now)).toBe(false)
    expect(isExpired('2020-01-01T00:00:00.000Z', now)).toBe(true)
  })
})

describe('validateScopes', () => {
  it('names the unknown scope', () => {
    const r = validateScopes(['mcp:read', 'root'])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.detail).toContain('root')
  })
})

describe('scopeForRoute', () => {
  const agent = effectiveScopes('agent', undefined)
  const admin = effectiveScopes('admin', undefined)
  const mini = [...MINI_TOKEN_SCOPES]

  it('lets an agent read MCP and pull, and refuses a push into an owned vault', () => {
    expect(scopeForRoute({ path: '/mcp', method: 'POST', scopes: agent, vaultWritable: true }).ok).toBe(true)
    expect(scopeForRoute({ path: '/sync/manifest', method: 'POST', scopes: agent, vaultWritable: true }).ok).toBe(true)
    const push = scopeForRoute({ path: '/sync/plan', method: 'POST', scopes: agent, vaultWritable: true })
    expect(push).toMatchObject({ ok: false, scope: 'vault:sync', legacy: true })
  })

  it('still lets an agent push when this process does not own the vault', () => {
    expect(scopeForRoute({ path: '/sync/plan', method: 'POST', scopes: agent, vaultWritable: false }).ok).toBe(true)
  })

  it('opens Mini routes to the Mini set and keeps token minting shut', () => {
    expect(scopeForRoute({ path: '/admin/skills', method: 'POST', scopes: mini, vaultWritable: true }).ok).toBe(true)
    expect(scopeForRoute({ path: '/admin/prompts', method: 'POST', scopes: mini, vaultWritable: true }).ok).toBe(true)
    expect(scopeForRoute({ path: '/admin/prompts/create', method: 'POST', scopes: mini, vaultWritable: true }).ok).toBe(true)
    expect(scopeForRoute({ path: '/admin/behaviour', method: 'PUT', scopes: mini, vaultWritable: true }).ok).toBe(true)
    expect(scopeForRoute({ path: '/sync/file', method: 'POST', scopes: mini, vaultWritable: true }).ok).toBe(true)
    const mint = scopeForRoute({ path: '/admin/tokens', method: 'POST', scopes: mini, vaultWritable: true })
    expect(mint).toMatchObject({ ok: false, scope: 'tokens:admin' })
  })

  it('keeps settings behind a full admin grant', () => {
    expect(scopeForRoute({ path: '/admin/settings', method: 'PUT', scopes: mini, vaultWritable: true }).ok).toBe(false)
    expect(scopeForRoute({ path: '/admin/settings', method: 'GET', scopes: admin, vaultWritable: true }).ok).toBe(true)
  })

  it('does not ask whoami for a scope', () => {
    expect(scopeForRoute({ path: '/mcp/whoami', method: 'GET', scopes: [], vaultWritable: true }).ok).toBe(true)
  })
})
