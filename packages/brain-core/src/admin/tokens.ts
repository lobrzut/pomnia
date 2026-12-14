// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Managing who may connect — the "users" of a Pomnia server.
 *
 * Pomnia is single-user by design: one person, one vault, one USER.md. What it
 * has several of is *clients* — a laptop, a phone, a CI job, an agent on
 * another machine — and those are what need issuing and revoking. Calling them
 * users would promise per-person isolation this server does not implement.
 *
 * Two roles, and the distinction is the whole reason this file exists:
 *
 *   agent   MCP + replication. What you hand to Claude Code, Cursor, a script.
 *   admin   the above plus changing settings, issuing tokens, taking the vault.
 *
 * A token is shown once, at creation. There is no "reveal" — the file is the
 * only copy, and an endpoint that hands tokens back turns one leaked admin
 * credential into every credential.
 */

import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'

import { writeFileKeepingPrev } from '../archive/durableWrite.js'
import type { TokenRole } from '../mcp/auth.js'
import {
  effectiveScopes,
  isExpired,
  isTokenScope,
  type TokenScope,
  validateScopes,
} from '../mcp/scopes.js'
import { withStoreLock } from '../storage/storeLock.js'

export interface StoredToken {
  name: string
  token: string
  role: TokenRole
  created: string
  /** Set by the auth gate on use; absent until first seen. */
  lastUsed?: string
  /**
   * Absent on every token issued before scopes existed. Readers apply the
   * role default; writers must not invent this field on touch, or a later
   * reader cannot tell "legacy admin" from "admin, explicitly narrowed".
   */
  scopes?: TokenScope[]
  /** ISO time. Absent means the token does not expire. */
  expiresAt?: string
}

/** What an admin may look at: everything except the secret. */
export interface TokenSummary {
  name: string
  role: TokenRole
  created: string
  lastUsed?: string
  /** Effective grant: explicit scopes, or the role default when none were stored. */
  scopes: TokenScope[]
  /** True when the file has no scopes field and the role supplied these. */
  implicitScopes: boolean
  expiresAt?: string
  expired: boolean
  /** First 8 characters, so a person can tell two entries apart. */
  hint: string
}

const NAME_RE = /^[\w .\-@]{1,64}$/

export function validateTokenName(input: string): { ok: true; name: string } | { ok: false; detail: string } {
  const name = (input ?? '').trim()
  if (!name) return { ok: false, detail: 'Nazwa nie może być pusta.' }
  if (!NAME_RE.test(name)) {
    return { ok: false, detail: 'Dozwolone: litery, cyfry, spacja i . - _ @ (do 64 znaków).' }
  }
  return { ok: true, name }
}

/**
 * 32 bytes from the CSPRNG, base64url, prefixed so it is recognisable in a
 * config file and greppable in a leak.
 */
export function mintToken(): string {
  return `btk_${randomBytes(32).toString('base64url')}`
}

export function summarise(t: StoredToken, now = Date.now()): TokenSummary {
  return {
    name: t.name,
    role: t.role,
    created: t.created,
    ...(t.lastUsed ? { lastUsed: t.lastUsed } : {}),
    scopes: effectiveScopes(t.role, t.scopes),
    implicitScopes: t.scopes === undefined,
    ...(t.expiresAt ? { expiresAt: t.expiresAt } : {}),
    expired: isExpired(t.expiresAt, now),
    hint: `${t.token.slice(0, 12)}…`,
  }
}

/**
 * Every token in the store, or a throw.
 *
 * This used to swallow every error and return `[]`, which made "the store
 * could not be read" indistinguishable from "the store is empty". Three
 * callers read and then write, so one transient failure during createToken
 * would have persisted a store holding only the new token — every other
 * credential erased, silently, by an operation that looked like it succeeded.
 *
 * Callers that only read should use readTokensOrEmpty and fail closed.
 */
export async function readTokens(file: string): Promise<StoredToken[]> {
  let raw: string
  try {
    raw = (await fs.readFile(file, 'utf8')).replace(/^﻿/, '')
  } catch (e) {
    // A store that is not there yet is empty. Anything else — an I/O error,
    // a truncated file, a permission change — is an unknown, and the two must
    // not look alike to a caller that is about to write.
    if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return []
    throw e
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (e) {
    throw new Error(`token store is not valid JSON: ${(e as Error).message}`)
  }
  if (!Array.isArray(parsed)) {
    throw new Error('token store must be a JSON array')
  }
  return parsed.map((entry, i) => parseStoredToken(entry, i))
}

function parseStoredToken(entry: unknown, index: number): StoredToken {
  if (!entry || typeof entry !== 'object') {
    throw new Error(`token store[${index}] is not an object`)
  }
  const e = entry as Partial<StoredToken>
  if (typeof e.token !== 'string' || !e.token) {
    throw new Error(`token store[${index}] missing token`)
  }
  if (e.role !== undefined && e.role !== 'admin' && e.role !== 'agent') {
    throw new Error(`token store[${index}] has unknown role`)
  }
  if (e.name !== undefined && typeof e.name !== 'string') {
    throw new Error(`token store[${index}] has invalid name`)
  }
  if (e.created !== undefined && typeof e.created !== 'string') {
    throw new Error(`token store[${index}] has invalid created`)
  }
  if (e.lastUsed !== undefined && typeof e.lastUsed !== 'string') {
    throw new Error(`token store[${index}] has invalid lastUsed`)
  }
  if (e.expiresAt !== undefined && typeof e.expiresAt !== 'string') {
    throw new Error(`token store[${index}] has invalid expiresAt`)
  }
  // A present scopes field is exact. A non-array is corruption, not "use the
  // role" — that fallback is only for a field that was never written.
  let scopes: TokenScope[] | undefined
  if (e.scopes !== undefined) {
    if (!Array.isArray(e.scopes)) {
      throw new Error(`token store[${index}] has invalid scopes`)
    }
    for (const scope of e.scopes) {
      if (!isTokenScope(scope)) {
        throw new Error(`token store[${index}] has an unknown scope`)
      }
    }
    scopes = effectiveScopes('agent', e.scopes)
  }
  return {
    name: typeof e.name === 'string' ? e.name : '?',
    token: e.token,
    role: e.role === 'admin' ? 'admin' : 'agent',
    created: typeof e.created === 'string' ? e.created : new Date().toISOString(),
    ...(typeof e.lastUsed === 'string' ? { lastUsed: e.lastUsed } : {}),
    ...(scopes ? { scopes } : {}),
    ...(typeof e.expiresAt === 'string' ? { expiresAt: e.expiresAt } : {}),
  }
}

/**
 * Tokens for a decision that only reads.
 *
 * Fails closed: an unreadable store means no request can be authorised, which
 * is the safe direction for an auth gate. Never use this before a write — see
 * readTokens.
 */
export async function readTokensOrEmpty(file: string): Promise<StoredToken[]> {
  try {
    return await readTokens(file)
  } catch {
    return []
  }
}

/**
 * True when a mode leaves any group- or other-bit set — i.e. a file meant to be
 * 0600 is readable by someone other than its owner. Owner-only modes (0600,
 * 0700) return false; 0640, 0666, 0604 return true.
 */
export function modeExposesSecret(mode: number): boolean {
  return (mode & 0o077) !== 0
}

// Warn at most once per process: touchToken rewrites the store roughly once a
// minute, and a permission problem that cannot be fixed here must not become a
// line every minute for the life of the daemon.
let warnedTokenMode = false

async function writeTokens(file: string, tokens: StoredToken[]): Promise<void> {
  await fs.mkdir(dirname(file), { recursive: true })
  // 0600 at creation: a token file that is world-readable for even a moment
  // has been readable for long enough. Unique tmp + fsync via durableWrite.
  await writeFileKeepingPrev(file, Buffer.from(`${JSON.stringify(tokens, null, 2)}\n`, 'utf8'), {
    mode: 0o600,
  })
  // openSync's mode is a request the filesystem may refuse. A CIFS/SMB mount
  // pins its own permissions and drops chmod silently, so the store we just
  // asked to keep at 0600 can land 0666 while every call still reports success
  // — the plaintext secrets then sit group/world-readable at rest. Read the
  // mode back and say so once, rather than trust the ask.
  // Windows reports 0666 for files that NTFS ACLs actually protect per-user, so
  // the mode bits are only meaningful on POSIX — where the CIFS problem lives.
  if (!warnedTokenMode && process.platform !== 'win32') {
    try {
      const { mode } = await fs.stat(file)
      if (modeExposesSecret(mode)) {
        warnedTokenMode = true
        console.error(
          `[pomnia-core] WARNING: token store ${file} is mode ${(mode & 0o777).toString(8)}, not 0600 — ` +
            'the filesystem ignored chmod (CIFS/SMB share?). Plaintext secrets are group/world-readable at ' +
            'rest. Fix with mount options (uid/gid + file_mode=0600) or move the store off the share.',
        )
      }
    } catch {
      // A stat failure must never turn a successful write into a thrown error.
    }
  }
}

export type CreateResult =
  | { ok: true; token: string; summary: TokenSummary }
  | { ok: false; detail: string }

export async function createToken(
  file: string,
  opts: { name: string; role: TokenRole; scopes?: readonly string[]; expiresAt?: string },
): Promise<CreateResult> {
  const name = validateTokenName(opts.name)
  if (!name.ok) return { ok: false, detail: name.detail }
  let scopes: TokenScope[] | undefined
  if (opts.scopes !== undefined) {
    const parsed = validateScopes(opts.scopes)
    if (!parsed.ok) return { ok: false, detail: parsed.detail }
    scopes = parsed.scopes
  }

  return withStoreLock(file, async () => {
    const tokens = await readTokens(file)
    if (tokens.some((t) => t.name.toLowerCase() === name.name.toLowerCase())) {
      // Two entries with one name makes revocation ambiguous, which is the
      // moment you least want ambiguity.
      return { ok: false, detail: `Token o nazwie „${name.name}" już istnieje.` }
    }
    const entry: StoredToken = {
      name: name.name,
      token: mintToken(),
      role: opts.role === 'admin' ? 'admin' : 'agent',
      created: new Date().toISOString(),
      ...(scopes ? { scopes } : {}),
      ...(opts.expiresAt ? { expiresAt: opts.expiresAt } : {}),
    }
    await writeTokens(file, [...tokens, entry])
    return { ok: true, token: entry.token, summary: summarise(entry) }
  })
}

export type RevokeResult = { ok: true; name: string } | { ok: false; detail: string }

/**
 * Revoking is by name, never by the secret: an admin should not have to paste
 * a credential to destroy it, and the panel never has it to paste.
 */
export async function revokeToken(file: string, name: string): Promise<RevokeResult> {
  return withStoreLock(file, async () => {
    const tokens = await readTokens(file)
    const target = tokens.find((t) => t.name === name)
    if (!target) return { ok: false, detail: `Nie ma tokena o nazwie „${name}".` }

    const now = Date.now()
    const canMint = (t: StoredToken): boolean =>
      !isExpired(t.expiresAt, now) && effectiveScopes(t.role, t.scopes).includes('tokens:admin')
    if (canMint(target) && tokens.filter(canMint).length === 1) {
      // Locking yourself out of your own server is recoverable only over SSH.
      // Refusing costs one extra step; not refusing costs an evening.
      // Counted by the tokens:admin grant, not the role string: a narrowed
      // admin token cannot mint a replacement, so it must not be the one
      // that "counts" as the spare.
      return {
        ok: false,
        detail: 'To ostatni token administratora — najpierw utwórz drugi, potem odbierz ten.',
      }
    }
    await writeTokens(
      file,
      tokens.filter((t) => t.name !== name),
    )
    return { ok: true, name }
  })
}

/** Record that a token was seen. Best-effort: a failed write must not deny access. */
export async function touchToken(file: string, name: string): Promise<void> {
  try {
    await withStoreLock(file, async () => {
      const tokens = await readTokens(file)
      const t = tokens.find((x) => x.name === name)
      if (!t) return
      const now = new Date().toISOString()
      // Once a minute is plenty. Rewriting the file on every request would make
      // the auth gate's mtime cache useless and re-read tokens constantly.
      if (t.lastUsed && Date.parse(now) - Date.parse(t.lastUsed) < 60_000) return
      t.lastUsed = now
      await writeTokens(file, tokens)
    })
  } catch {
    // Telemetry must not deny access, nor resurrect a corrupt store.
  }
}
