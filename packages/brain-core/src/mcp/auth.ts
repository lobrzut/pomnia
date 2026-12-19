// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Bearer auth for non-loopback deployments.
 *
 * config/index.ts has always documented this as "Skipped when host ===
 * 127.0.0.1 (localhost trust, Pomnia-embedded mode); enforced otherwise" — but
 * nothing enforced it. Starting the daemon with `--host 0.0.0.0` published the
 * whole MCP surface, including the vault search and note-writing tools, to
 * anyone on the network.
 *
 * Behaviour mirrors the Python `pipeline/mcp_auth_proxy.py` so one tokens file
 * serves both while the two coexist:
 *
 *   <dataDir>/mcp-tokens.json
 *   [ { "name": "claude-code-laptop", "token": "btk_…", "created": "…" }, … ]
 *
 * The file is re-read on change, so tokens can be added or revoked without a
 * restart — revocation that needs a restart tends not to happen. The look is
 * at the bytes, not the mtime: a same-second rewrite (and some filesystems
 * only stamp whole seconds) must still be picked up.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'

import { clientAddress } from './clientAddress.js'
import { defaultScopesForRole, effectiveScopes, isExpired, type TokenScope } from './scopes.js'

/**
 * What a token is allowed to do.
 *
 * One class of token was fine while the only surface was MCP. It stops being
 * fine the moment the server can be *configured* over HTTP: a token handed to
 * an agent would then also let that agent repoint Ollama, mint itself more
 * tokens, or seize the vault. Those are different powers and they need
 * different credentials.
 *
 * Entries with no role are `agent` — every token that exists today was issued
 * for an agent, and silently promoting them would be the opposite of a fix.
 */
export type TokenRole = 'agent' | 'admin'

export interface AuthResult {
  ok: boolean
  /** Token name on success — safe to log. The raw token never is. */
  name?: string
  role?: TokenRole
  /** Effective scopes. Present on success. Loopback is a full admin grant. */
  scopes?: TokenScope[]
  /** Set when the token carries an expiry. Null when it does not. */
  expiresAt?: string | null
  reason?: 'no_header' | 'bad_token' | 'no_tokens_configured' | 'rate_limited' | 'forbidden' | 'expired'
  retryAfterSec?: number
}

/** Loopback deployments are trusted: the port is not reachable off-box. */
export function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === '::1' || host === 'localhost'
}

function digest(s: string): Buffer {
  return createHash('sha256').update(s, 'utf8').digest()
}

/**
 * Constant-time compare over fixed-length digests. Comparing the raw strings
 * would leak token length through timing and through the early-exit on length.
 */
function sameToken(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b))
}

interface TokenEntry {
  name: string
  token: string
  role: TokenRole
  scopes: TokenScope[]
  expiresAt?: string
  /** Explicit scopes were present and none of them are known. 401, not a grant. */
  unknownScopes?: boolean
}

export interface AuthGate {
  /** False for loopback binds — callers can skip the check entirely. */
  readonly required: boolean
  /**
   * `need` is the role the endpoint requires. A valid agent token on an admin
   * endpoint is `forbidden` (403), not `bad_token` (401) — the credential is
   * real, the scope is wrong, and telling the caller to try another token
   * would send them looking for a problem that is not there.
   */
  check(req: IncomingMessage, need?: TokenRole): Promise<AuthResult>
  /**
   * Same token comparison as `check`, but records nothing against the rate
   * limit. For surfaces where an anonymous request is expected rather than
   * suspicious — the status page — so page views cannot lock out agents.
   */
  peek(req: IncomingMessage, need?: TokenRole): Promise<boolean>
  /** Count of currently loaded tokens — for startup logging and /healthz. */
  tokenCount(): Promise<number>
}

export interface AuthGateOptions {
  host: string
  tokensFile: string
  maxFailsPerMinute: number
  /**
   * Peers allowed to set X-Forwarded-For. Empty (default) means always use
   * socket.remoteAddress — a client cannot reset its own rate-limit budget.
   */
  trustedProxies?: readonly string[]
  /** Test seam. */
  now?: () => number
}

export function createAuthGate(opts: AuthGateOptions): AuthGate {
  const now = opts.now ?? Date.now
  const required = !isLoopbackHost(opts.host)
  const trustedProxies = opts.trustedProxies ?? []

  let cached: TokenEntry[] = []
  let cachedDigest = ''
  let checkedAt = 0

  async function loadTokens(): Promise<TokenEntry[]> {
    const t = now()
    // Cheap guard so a burst of requests does not read the file per request.
    if (t - checkedAt < 2000) return cached
    checkedAt = t
    let raw: string
    try {
      raw = await readFile(opts.tokensFile, 'utf8')
    } catch {
      cached = []
      cachedDigest = ''
      return cached
    }
    const digest = createHash('sha256').update(raw).digest('hex')
    // Same bytes as last time: skip the parse. A new token of the same length
    // does not move every filesystem's mtime, so size and mtime are not enough.
    if (digest === cachedDigest && cachedDigest !== '') return cached
    try {
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) as unknown
      cached = Array.isArray(parsed)
        ? parsed
            .filter((e): e is TokenEntry => !!e && typeof e === 'object' && typeof (e as TokenEntry).token === 'string')
            .map((e) => {
              // Anything that is not exactly "admin" is an agent. A typo in the
              // role field must not hand out administrative access.
              const role = (e as { role?: unknown }).role === 'admin' ? 'admin' : 'agent'
              const rawScopes = (e as { scopes?: unknown }).scopes
              // Missing field → role default. Present but not an array → no
              // grant. Unknown names inside an array are dropped, not granted.
              const scopes = effectiveScopes(role, rawScopes === undefined ? undefined : rawScopes)
              const expiresAt = (e as { expiresAt?: unknown }).expiresAt
              const unknownScopes = Array.isArray(rawScopes) && rawScopes.length > 0 && scopes.length === 0
              return {
                name: typeof e.name === 'string' ? e.name : '?',
                token: e.token,
                role,
                scopes,
                ...(typeof expiresAt === 'string' ? { expiresAt } : {}),
                ...(unknownScopes ? { unknownScopes: true } : {}),
              }
            })
        : []
      cachedDigest = digest
    } catch {
      // Unreadable or malformed: treat as "no tokens", i.e. deny everything.
      // Failing open here would turn a typo into an open MCP server.
      //
      // Do not remember the digest. Caching the refusal against the bytes meant
      // the gate looked again only once the file changed, and with every
      // request refused nothing changed it: a healthy server answering 401 to
      // every token until someone rewrote the store. Leaving it unset retries
      // on the next read, two seconds later, still closed while the store stays
      // bad — including when a repair lands without moving the mtime.
      cached = []
      cachedDigest = ''
    }
    return cached
  }

  /** Sliding-window failure counter per client address. */
  const fails = new Map<string, number[]>()

  function clientKey(req: IncomingMessage): string {
    return clientAddress(req, trustedProxies)
  }

  function rateLimited(key: string): number {
    const t = now()
    const win = (fails.get(key) ?? []).filter((ts) => t - ts < 60_000)
    fails.set(key, win)
    if (win.length < opts.maxFailsPerMinute) return 0
    return Math.ceil((60_000 - (t - win[0]!)) / 1000)
  }

  function registerFail(key: string): void {
    const t = now()
    const win = (fails.get(key) ?? []).filter((ts) => t - ts < 60_000)
    win.push(t)
    fails.set(key, win)
  }

  return {
    required,

    async tokenCount() {
      return (await loadTokens()).length
    },

    /**
     * Is this request carrying a valid token? — asked without consequences.
     *
     * `check` registers a failure on every miss, which is right for an endpoint
     * where a miss is an attempt. The status page is not that: it serves anyone
     * who opens the address, so routing it through `check` would let ordinary
     * page views burn the rate-limit budget and lock out the agents. Same
     * comparison, no bookkeeping.
     */
    async peek(req: IncomingMessage, need?: TokenRole): Promise<boolean> {
      if (!required) return true
      const header = req.headers.authorization ?? ''
      if (!/^bearer\s+/i.test(header)) return false
      const presented = header.replace(/^bearer\s+/i, '').trim()
      for (const entry of await loadTokens()) {
        if (sameToken(presented, entry.token)) {
          if (entry.unknownScopes || isExpired(entry.expiresAt, now())) return false
          return need !== 'admin' || entry.role === 'admin'
        }
      }
      return false
    },

    async check(req: IncomingMessage, need?: TokenRole): Promise<AuthResult> {
      // Loopback is trusted for everything, admin included: the port is not
      // reachable off-box, and this is the mode Pomnia Desktop embeds.
      if (!required) {
        return { ok: true, name: 'loopback', role: 'admin', scopes: defaultScopesForRole('admin'), expiresAt: null }
      }

      const key = clientKey(req)
      const header = req.headers.authorization ?? ''

      // A valid token is checked BEFORE the rate limit and bypasses it. The
      // limit exists to make guessing pointless, and a correct token is not a
      // guess — refusing it because someone behind the same address burned the
      // budget is a self-inflicted outage, which is the likelier event by far.
      if (/^bearer\s+/i.test(header)) {
        const presented = header.replace(/^bearer\s+/i, '').trim()
        for (const entry of await loadTokens()) {
          if (!sameToken(presented, entry.token)) continue
          if (entry.unknownScopes) {
            // The secret matches a row we cannot interpret. 401, same as a
            // token that is not in the file, and not a guess — do not count it.
            return { ok: false, name: entry.name, role: entry.role, reason: 'bad_token' }
          }
          if (isExpired(entry.expiresAt, now())) {
            // A real credential that has lapsed is not a guess. Counting it
            // would lock the client out of the token it is about to replace.
            return {
              ok: false,
              name: entry.name,
              role: entry.role,
              scopes: entry.scopes,
              expiresAt: entry.expiresAt ?? null,
              reason: 'expired',
            }
          }
          if (need === 'admin' && entry.role !== 'admin') {
            // Not a failed guess, so it does not feed the rate limiter: an
            // agent reaching an admin route is a misconfiguration, and burning
            // the budget for it would take the working agents down with it.
            return { ok: false, name: entry.name, role: entry.role, scopes: entry.scopes, reason: 'forbidden' }
          }
          return {
            ok: true,
            name: entry.name,
            role: entry.role,
            scopes: entry.scopes,
            expiresAt: entry.expiresAt ?? null,
          }
        }
      }

      registerFail(key)
      const wait = rateLimited(key)
      if (wait > 0) return { ok: false, reason: 'rate_limited', retryAfterSec: wait }

      if (!/^bearer\s+/i.test(header)) return { ok: false, reason: 'no_header' }
      // Distinguished from bad_token so a deploy with no tokens file is
      // diagnosable from the logs instead of looking like a client problem.
      if ((await loadTokens()).length === 0) return { ok: false, reason: 'no_tokens_configured' }
      return { ok: false, reason: 'bad_token' }
    },
  }
}
