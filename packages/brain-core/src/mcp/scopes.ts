// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * What a bearer is allowed to do, narrower than admin | agent.
 *
 * Roles stay. A token with no `scopes` field means what it meant the day it
 * was issued: admin is every scope, agent is MCP read plus the write tools
 * agents already had (`save_conversation`, `checkpoint_session`, `memory`).
 * A token that lists scopes has exactly those, and nothing the role would
 * have added. That is how Mini can stop holding a full admin token.
 *
 * Unknown scope names are not a grant. An unparseable or past `expiresAt`
 * is not a credential: the gate answers 401, the same as an unknown token.
 */

export const TOKEN_SCOPES = [
  'mcp:read',
  'notes:write',
  'vault:sync',
  'skills:write',
  'prompts:write',
  'behaviour:write',
  'tokens:admin',
  'inbox:write',
  'inbox:review',
] as const

export type TokenScope = (typeof TOKEN_SCOPES)[number]

export type TokenRoleName = 'admin' | 'agent'

/** What an agent token could already do before scopes existed. */
/** MCP read, the note writes an agent already had, and appending to the inbox. */
export const AGENT_DEFAULT_SCOPES: readonly TokenScope[] = ['mcp:read', 'notes:write', 'inbox:write']

/** What an admin token could already do: every route this server gates. */
export const ADMIN_DEFAULT_SCOPES: readonly TokenScope[] = [...TOKEN_SCOPES]

/**
 * The credential Mini keeps after it has minted one.
 *
 * Enough for skills, prompts, behaviour, note ingest and vault sync, and for
 * reading MCP. Not enough to mint tokens, change the embedder, or claim the
 * vault. Agent configs still get a separate agent token (the defaults above).
 */
export const MINI_TOKEN_SCOPES: readonly TokenScope[] = [
  'notes:write',
  'vault:sync',
  'behaviour:write',
  'skills:write',
  'prompts:write',
  'mcp:read',
  'inbox:review',
]

const SCOPE_SET = new Set<string>(TOKEN_SCOPES)

export function isTokenScope(value: unknown): value is TokenScope {
  return typeof value === 'string' && SCOPE_SET.has(value)
}

export function defaultScopesForRole(role: TokenRoleName): TokenScope[] {
  return role === 'admin' ? [...ADMIN_DEFAULT_SCOPES] : [...AGENT_DEFAULT_SCOPES]
}

/**
 * Effective grant.
 *
 * `scopes === undefined` is a legacy row: the role decides.
 * A present array is exact, with unknown names dropped and duplicates collapsed.
 * A non-array (corrupt) is an empty grant — fail closed, do not fall back to
 * the role, which would turn a typo into admin.
 */
export function effectiveScopes(role: TokenRoleName, scopes: unknown): TokenScope[] {
  if (scopes === undefined) return defaultScopesForRole(role)
  if (!Array.isArray(scopes)) return []
  const out: TokenScope[] = []
  for (const entry of scopes) {
    if (isTokenScope(entry) && !out.includes(entry)) out.push(entry)
  }
  return out
}

export function hasScope(scopes: readonly TokenScope[] | undefined, need: TokenScope): boolean {
  return !!scopes?.includes(need)
}

export function firstMissing(scopes: readonly TokenScope[], need: readonly TokenScope[]): TokenScope | null {
  for (const scope of need) {
    if (!scopes.includes(scope)) return scope
  }
  return null
}

/** Create-time check. Unknown names are a 400, not a silent drop. */
export function validateScopes(
  input: readonly string[],
): { ok: true; scopes: TokenScope[] } | { ok: false; detail: string } {
  const scopes: TokenScope[] = []
  for (const entry of input) {
    if (!isTokenScope(entry)) return { ok: false, detail: `unknown scope: ${entry}` }
    if (!scopes.includes(entry)) scopes.push(entry)
  }
  if (scopes.length === 0) {
    return { ok: false, detail: 'scopes must list at least one scope, or be omitted for the role default' }
  }
  return { ok: true, scopes }
}

/**
 * Accept an expiry on create. Reading a stored value is separate: a past
 * date stays in the file and the gate rejects the bearer.
 */
export function parseExpiresAt(
  value: unknown,
  now = Date.now(),
): { ok: true; expiresAt?: string } | { ok: false; detail: string } {
  if (value === undefined || value === null || value === '') return { ok: true }
  if (typeof value !== 'string') return { ok: false, detail: 'expiresAt must be an ISO date' }
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return { ok: false, detail: 'expiresAt is not a date' }
  if (parsed <= now) return { ok: false, detail: 'expiresAt must be in the future' }
  return { ok: true, expiresAt: new Date(parsed).toISOString() }
}

/** Missing, unparseable, or not in the future. Fail closed. */
export function isExpired(expiresAt: string | undefined, now: number): boolean {
  if (!expiresAt) return false
  const parsed = Date.parse(expiresAt)
  if (!Number.isFinite(parsed)) return true
  return parsed <= now
}

/** MCP tools that write the vault today. Anything else on /mcp is a read. */
const NOTE_WRITE_TOOLS = new Set(['save_conversation', 'checkpoint_session', 'memory'])

export function mcpToolWriteScope(name: string): TokenScope | null {
  if (name === 'inbox_append') return 'inbox:write'
  return NOTE_WRITE_TOOLS.has(name) ? 'notes:write' : null
}

/** Tool name from a tools/call body, or null when this request is not one. */
export function toolNameFromMcpBody(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const record = body as { method?: unknown; params?: { name?: unknown } }
  if (record.method !== 'tools/call') return null
  const name = record.params?.name
  return typeof name === 'string' && name ? name : null
}

export type ScopeDecision = { ok: true } | { ok: false; scope: TokenScope; legacy: boolean }

/**
 * Which scope this route needs, given the vault is owned here.
 *
 * `null` from the inner helper means any authenticated token — a replica
 * still accepts a push from an agent, because a bad push there costs a
 * resync, not the only copy.
 *
 * `unrestricted` is the rest of /admin (settings, users, vault claim,
 * distill). Those stay behind a full admin grant. A Mini token does not
 * have one, which is the point.
 */
export function scopeForRoute(opts: {
  path: string
  method: string
  scopes: readonly TokenScope[]
  vaultWritable: boolean
}): ScopeDecision {
  const need = requiredScope(opts.path, opts.method, opts.vaultWritable)
  if (need === null) return { ok: true }
  if (need === 'unrestricted') {
    const missing = firstMissing(opts.scopes, ADMIN_DEFAULT_SCOPES)
    return missing ? { ok: false, scope: missing, legacy: false } : { ok: true }
  }
  if (opts.scopes.includes(need.scope)) return { ok: true }
  return { ok: false, scope: need.scope, legacy: need.legacy }
}

function requiredScope(
  path: string,
  method: string,
  vaultWritable: boolean,
): { scope: TokenScope; legacy: boolean } | 'unrestricted' | null {
  if (path === '/mcp/whoami' || path === '/mcp/whoami/') return null

  if (path === '/sync/plan' || path === '/sync/file' || path === '/sync/reindex') {
    return vaultWritable ? { scope: 'vault:sync', legacy: true } : null
  }
  if (path === '/sync/manifest' || path === '/sync/fetch') return { scope: 'mcp:read', legacy: false }

  const archiveWrite =
    path === '/archive/manifest' || path.startsWith('/archive/blob/')
      ? method === 'PUT' || method === 'POST'
      : false
  if (archiveWrite) return vaultWritable ? { scope: 'vault:sync', legacy: true } : null
  if (path.startsWith('/archive/')) return { scope: 'mcp:read', legacy: false }

  if (path.startsWith('/mcp')) return { scope: 'mcp:read', legacy: false }

  if (path === '/admin/skills' || path.startsWith('/admin/skills/')) {
    return { scope: 'skills:write', legacy: false }
  }
  if (path === '/admin/prompts' || path.startsWith('/admin/prompts/')) {
    return { scope: 'prompts:write', legacy: false }
  }
  if (path === '/admin/behaviour' || path.startsWith('/admin/behaviour/')) {
    return { scope: 'behaviour:write', legacy: false }
  }
  if (path === '/admin/tokens' || path.startsWith('/admin/tokens/')) {
    return { scope: 'tokens:admin', legacy: false }
  }
  if (path === '/admin/inbox' || path.startsWith('/admin/inbox/')) {
    return { scope: 'inbox:review', legacy: false }
  }
  if (path.startsWith('/admin/')) return 'unrestricted'
  return null
}

/**
 * 403 body.
 *
 * Sync and archive writes keep `error: write_needs_admin` because that is
 * the string the desktop client already branches on. Every refusal also
 * names `missing_scope`, which is the field new clients should read.
 * `code` repeats `error` so either spelling finds the same answer.
 */
export function scopeDeniedBody(scope: TokenScope, legacy: boolean, hint: string): {
  error: 'write_needs_admin' | 'missing_scope'
  missing_scope: TokenScope
  scope: TokenScope
  code: 'write_needs_admin' | 'missing_scope'
  hint: string
} {
  const error = legacy ? 'write_needs_admin' : 'missing_scope'
  return { error, missing_scope: scope, scope, code: error, hint }
}

export function scopeDenialHint(path: string, scope: TokenScope, legacy: boolean, owner: string): string {
  if (legacy && path.startsWith('/sync')) {
    return (
      `This instance owns the vault (${owner}), so a push here writes the source of truth. ` +
      'That needs an admin token: `brain-core --add-token <name> --role admin` (install.sh and the container image put `brain-core` on PATH). ' +
      `Missing scope: ${scope}. ` +
      'An agent token can still push to a read-only replica, and may always pull via /sync/manifest + /sync/fetch.'
    )
  }
  if (legacy && path.startsWith('/archive')) {
    return (
      `This instance owns the vault (${owner}), so archive writes need the ${scope} scope. ` +
      'That needs an admin token: `brain-core --add-token <name> --role admin` (install.sh and the container image put `brain-core` on PATH).'
    )
  }
  if (path.startsWith('/admin/') && !legacy) {
    const narrowed =
      scope === 'skills:write' ||
      scope === 'prompts:write' ||
      scope === 'behaviour:write' ||
      scope === 'tokens:admin' ||
      scope === 'inbox:review'
    if (narrowed) return `Missing scope ${scope}.`
    return (
      `Missing scope ${scope}. This route is not covered by a narrower scope — ` +
      'it needs an admin token, which holds every scope.'
    )
  }
  return `Missing scope ${scope}.`
}
