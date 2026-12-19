// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Ask the server what a token is, instead of asking the user.
 *
 * A current server answers `GET /mcp/whoami` with the token's role and scopes.
 * An older one 404s that path; `GET /admin/tokens` is then the test it always
 * was — 200 only for an admin token.
 *
 * `scoped` is a token that can do more than an agent and less than an admin
 * (Mini's credential). It must not be written into an MCP client config, and
 * it cannot mint further tokens.
 *
 * Deliberately does not report "invalid" for a legacy 401/403. A token that
 * is not admin may still be a perfectly good agent token, and whether it
 * works for MCP is a question the connection status already answers.
 */

import { ADMIN_DEFAULT_SCOPES, AGENT_DEFAULT_SCOPES, isTokenScope } from '../../../packages/brain-core/src/mcp/scopes.js'

export type TokenRole = 'admin' | 'not-admin' | 'scoped' | 'unreachable'

export interface TokenProbe {
  role: TokenRole
  detail: string
  /** whoami means this server understands scopes. legacy means it does not. */
  via: 'whoami' | 'legacy' | 'none'
}

function classifyScopes(role: unknown, scopes: string[]): TokenRole {
  const known = scopes.filter(isTokenScope)
  if (known.includes('tokens:admin')) return 'admin'
  if (ADMIN_DEFAULT_SCOPES.every((scope) => known.includes(scope))) return 'admin'
  const extra = known.filter((scope) => !AGENT_DEFAULT_SCOPES.includes(scope))
  if (extra.length > 0) return 'scoped'
  if (role === 'admin' && known.length === 0) return 'admin'
  return 'not-admin'
}

function isWhoami(body: unknown): body is { role: unknown; scopes: unknown[] } {
  return !!body && typeof body === 'object' && Array.isArray((body as { scopes?: unknown }).scopes)
}

export async function probeTokenRole(opts: {
  baseUrl: string
  token: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}): Promise<TokenProbe> {
  const token = opts.token.trim()
  if (!token) return { role: 'not-admin', detail: 'no token given', via: 'none' }

  const doFetch = opts.fetchImpl ?? fetch
  const base = opts.baseUrl.replace(/\/+$/, '')
  const headers = { accept: 'application/json', Authorization: `Bearer ${token}` }
  const timeout = opts.timeoutMs ?? 8000

  const ask = async (path: string): Promise<{ status: number; body: unknown }> => {
    const r = await doFetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(timeout) })
    let body: unknown = null
    try {
      body = await r.json()
    } catch {
      body = null
    }
    return { status: r.status, body }
  }

  try {
    const who = await ask('/mcp/whoami')
    if (who.status === 200 && isWhoami(who.body)) {
      const scopes = (who.body.scopes as unknown[]).filter((s): s is string => typeof s === 'string')
      const role = classifyScopes(who.body.role, scopes)
      return { role, detail: `whoami ${role}`, via: 'whoami' }
    }
    if (who.status === 401) {
      const reason =
        who.body && typeof who.body === 'object' && (who.body as { reason?: unknown }).reason === 'expired'
          ? 'token expired'
          : 'whoami refused it (401)'
      return { role: 'not-admin', detail: reason, via: 'whoami' }
    }
  } catch (e) {
    return { role: 'unreachable', detail: (e as Error).message, via: 'none' }
  }

  try {
    const admin = await ask('/admin/tokens')
    if (admin.status === 200) return { role: 'admin', detail: 'admin API accepted it', via: 'legacy' }
    if (admin.status === 401 || admin.status === 403) {
      return { role: 'not-admin', detail: `admin API refused it (${admin.status})`, via: 'legacy' }
    }
    // A 404 means this server has no admin API — an older brain-core, or
    // something else entirely. That is not evidence about the token, and
    // guessing 'admin' from it would hand the token to a mint call that fails.
    return { role: 'not-admin', detail: `admin API answered ${admin.status}`, via: 'legacy' }
  } catch (e) {
    return { role: 'unreachable', detail: (e as Error).message, via: 'none' }
  }
}
