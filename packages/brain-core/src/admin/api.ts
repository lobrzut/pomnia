// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * The admin surface: the few things you must be able to do to a Pomnia server
 * without opening an SSH session.
 *
 * Deliberately small. The rich views — charts, the knowledge graph, browsing
 * notes — belong in Pomnia Desktop, which talks to this same API. Rebuilding
 * that here would put a login, sessions and a CSRF surface inside the one
 * process that holds the vault, to duplicate work already done elsewhere.
 *
 * Every route requires an **admin** token. An agent token reaches MCP and
 * replication and nothing here — otherwise handing a token to an assistant
 * would hand it the power to repoint the embedder and mint itself more.
 *
 * No cookies anywhere. The panel keeps its token in a page variable and sends
 * it as a header, which removes cross-site request forgery as a category
 * rather than mitigating it.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'

import {
  createPrompt,
  createSkillPackage,
  deletePrompt,
  deleteSkill,
  listPrompts,
  readPrompt,
  readSkill,
  writePrompt,
  writeSkill,
  type LibraryError,
} from './library.js'
import { runListSkills } from '../mcp/tools/skills.js'
import { COLOR_SCHEMES, isColorScheme, readSettings, validateEmbedModel, validateOllamaUrl, writeSettings } from './settings.js'
import { acceptInbox, discardInbox, listInbox } from '../inbox/store.js'
import { parseExpiresAt } from '../mcp/scopes.js'
import { createToken, readTokens, revokeToken, summarise } from './tokens.js'
import {
  changePassword,
  createUser,
  deleteUser,
  readUsers,
  summariseUser,
} from './users.js'

export interface AdminDeps {
  dataDir: string
  tokensFile: string
  /**
   * Settings that live in the running config rather than a file: the handshake
   * phrase, auto-checkpoint, the instance label. Changing them takes effect on
   * the next tool listing, which is what makes them worth exposing at all.
   */
  runtime: {
    get(): RuntimeSettings
    set(next: Partial<RuntimeSettings>): void
  }
  /** Sessions to end when a password changes or an account is removed. */
  dropSessionsFor(username: string): number
  /** Everything the dashboard shows. Derived on each call, never cached. */
  overview(): Promise<unknown>
  /** Applied live so a settings change does not need a restart. */
  applyOllama(next: { ollamaUrl?: string; embedModel?: string }): void
  currentOllama(): { ollamaUrl: string; embedModel: string }
  /** Take write ownership of the vault for this instance. */
  claimVault(): Promise<{ previous: string | null; owner: string }>
  startReindex(): { started: boolean; reason?: string }
  vaultState(): {
    writable: boolean
    owner: string | null
    readOnlyFlag: boolean
    /** Absolute vault root this process is using (container/host path as seen by the daemon). */
    path: string
    /**
     * Optional operator hint for the bind on the host (e.g. POMNIA_VAULT_HOST_PATH /
     * BRAIN_VAULT_HOST_PATH). Shown when the in-process path is a container mount.
     */
    hostPath?: string | null
    /** Optional short label (POMNIA_VAULT_LABEL), sanitized — never e2e junk. */
    label?: string | null
    /** Optional override (POMNIA_VAULT_WHERE). Prefer smbPath / hostPath in the UI. */
    where?: string | null
    /** Real Windows UNC (POMNIA_VAULT_SMB / VAULT_SMB_UNC); fake notes become null. */
    smbPath?: string | null
  }
  /**
   * Full health report for the panel. `/healthz` redacts counts and reasons
   * without a bearer token; the session cookie is not one, so the Stan tab
   * must not curl the public probe.
   */
  health(): Promise<unknown>
  /** Distill worker: status + start/cancel. Absent when feature compiled out — always present now. */
  distill: {
    status(): unknown
    start(opts: { dryRun?: boolean; conversations?: unknown[] }): {
      started: boolean
      reason?: string
      status: unknown
    }
    cancel(): { cancelled: boolean }
  }
  /**
   * Where skills and prompts live. Two roots, not one: skills may sit in a
   * portable sidecar beside an encrypted vault, prompts always under the vault.
   */
  skillsRoot(): string
  vaultRoot(): string
  /**
   * Index a note that was just accepted out of the inbox. Absent in tests
   * that do not boot the embedder; the file is still on disk for the next reindex.
   */
  indexAccepted?(absPath: string, text: string): Promise<void>
}

export interface RuntimeSettings {
  handshakePhrase: string
  handshakeEnabled: boolean
  autoCheckpointEnabled: boolean
  instanceLabel: string
}

export interface AdminRequest {
  method: string
  path: string
  body: unknown
  /** Token or user name, for the audit line. Never the credential itself. */
  actor: string
}

export type AdminResponse = { status: number; body: unknown }

const j = (status: number, body: unknown): AdminResponse => ({ status, body })

/**
 * Every mutation gets a line in the journal with who did it.
 *
 * A self-hosted server has no other audit trail, and "who repointed Ollama at
 * a machine I do not recognise" is exactly the question you ask after the
 * fact, when the answer has to already exist.
 */
function audit(actor: string, what: string): void {
  console.error(`[pomnia-core] ADMIN ${actor}: ${what}`)
}

export async function handleAdmin(req: AdminRequest, deps: AdminDeps): Promise<AdminResponse> {
  const { method, path } = req

  // ── settings ────────────────────────────────────────────────────────────
  if (path === '/admin/settings' && method === 'GET') {
    const stored = await readSettings(deps.dataDir)
    const live = deps.currentOllama()
    return j(200, {
      // What is in effect right now, and what is pinned in the file. They
      // differ when the unit supplies a value the panel has not overridden,
      // and showing only one of them makes the other invisible.
      effective: live,
      stored: { ollamaUrl: stored.ollamaUrl ?? null, embedModel: stored.embedModel ?? null },
      updatedAt: stored.updatedAt ?? null,
      updatedBy: stored.updatedBy ?? null,
    })
  }

  if (path === '/admin/settings' && method === 'PUT') {
    const b = (req.body ?? {}) as { ollamaUrl?: unknown; embedModel?: unknown; colorScheme?: unknown }
    const next = await readSettings(deps.dataDir)
    // Read before applying. Comparing after would compare the new value with
    // itself, and the warning below would never fire.
    const modelBefore = deps.currentOllama().embedModel

    if (b.ollamaUrl !== undefined) {
      const v = validateOllamaUrl(String(b.ollamaUrl))
      if (!v.ok) return j(400, { error: 'invalid_ollama_url', reason: v.reason, detail: v.detail })
      next.ollamaUrl = v.url
    }
    if (b.embedModel !== undefined) {
      const v = validateEmbedModel(String(b.embedModel))
      if (!v.ok) return j(400, { error: 'invalid_embed_model', detail: v.detail })
      next.embedModel = v.model
    }
    if (b.colorScheme !== undefined) {
      if (!isColorScheme(b.colorScheme)) {
        return j(400, { error: 'invalid_color_scheme', detail: COLOR_SCHEMES.join(' | ') })
      }
      next.colorScheme = b.colorScheme
    }
    next.updatedAt = new Date().toISOString()
    next.updatedBy = req.actor
    await writeSettings(deps.dataDir, next)
    deps.applyOllama({ ollamaUrl: next.ollamaUrl, embedModel: next.embedModel })
    audit(
      req.actor,
      `settings → ollama=${next.ollamaUrl ?? '(unit)'} model=${next.embedModel ?? '(unit)'} ` +
        `colors=${next.colorScheme ?? '(unit)'}`,
    )

    // Changing the model invalidates every vector in the index, and an
    // incremental reindex will not notice: file contents did not change, so it
    // skips everything and reports success over a broken index.
    const modelChanged = next.embedModel !== undefined && next.embedModel !== modelBefore
    return j(200, {
      ok: true,
      effective: deps.currentOllama(),
      ...(modelChanged
        ? {
            warning:
              'Zmiana modelu unieważnia cały indeks. Przyrostowy reindeks tego NIE naprawi — trzeba usunąć library.db i zbudować od zera.',
          }
        : {}),
    })
  }

  // ── overview (the dashboard) ────────────────────────────────────────────
  if (path === '/admin/overview' && method === 'GET') {
    return j(200, await deps.overview())
  }

  // ── behaviour (runtime, no restart) ─────────────────────────────────────
  if (path === '/admin/behaviour' && method === 'GET') {
    return j(200, deps.runtime.get())
  }

  if (path === '/admin/behaviour' && method === 'PUT') {
    const b = (req.body ?? {}) as Partial<RuntimeSettings>
    const next: Partial<RuntimeSettings> = {}

    if (b.handshakePhrase !== undefined) {
      const phrase = String(b.handshakePhrase).trim()
      // The phrase is injected into every tool description an agent reads. A
      // long one wastes context on every single call; an empty one makes the
      // proof meaningless.
      if (phrase.length < 3 || phrase.length > 64) {
        return j(400, { error: 'invalid_phrase', detail: 'Fraza: od 3 do 64 znaków.' })
      }
      if (/[\r\n]/.test(phrase)) {
        return j(400, { error: 'invalid_phrase', detail: 'Fraza nie może zawierać nowej linii.' })
      }
      next.handshakePhrase = phrase
    }
    if (b.handshakeEnabled !== undefined) next.handshakeEnabled = b.handshakeEnabled === true
    if (b.autoCheckpointEnabled !== undefined) next.autoCheckpointEnabled = b.autoCheckpointEnabled === true
    if (b.instanceLabel !== undefined) {
      const label = String(b.instanceLabel).trim()
      if (!label || label.length > 64) {
        return j(400, { error: 'invalid_label', detail: 'Nazwa instancji: 1–64 znaki.' })
      }
      next.instanceLabel = label
    }

    deps.runtime.set(next)
    audit(req.actor, `behaviour → ${Object.keys(next).join(', ') || '(nothing)'}`)
    return j(200, { ok: true, ...deps.runtime.get() })
  }

  // ── users ───────────────────────────────────────────────────────────────
  if (path === '/admin/users' && method === 'GET') {
    return j(200, { users: (await readUsers(deps.dataDir)).map(summariseUser) })
  }

  if (path === '/admin/users' && method === 'POST') {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown; role?: unknown }
    if (b.role !== undefined && b.role !== 'admin') {
      // Login refuses anything but an admin, so a non-admin account is one that
      // can never sign in. Creating it silently would leave someone convinced
      // they had access and wondering why the password "does not work".
      return j(400, {
        error: 'invalid_role',
        detail: 'Konta panelu są zawsze administratorami — dla maszyn wydaj token w zakładce Klienci.',
      })
    }
    const r = await createUser(deps.dataDir, {
      username: String(b.username ?? ''),
      password: String(b.password ?? ''),
      role: 'admin',
    })
    if (!r.ok) return j(400, { error: 'invalid_user', detail: r.detail })
    audit(req.actor, `created user "${r.summary.username}" (${r.summary.role})`)
    return j(201, r.summary)
  }

  if (path.startsWith('/admin/users/') && path.endsWith('/password') && method === 'PUT') {
    const username = decodeURIComponent(path.slice('/admin/users/'.length, -'/password'.length))
    const b = (req.body ?? {}) as { password?: unknown }
    const r = await changePassword(deps.dataDir, username, String(b.password ?? ''))
    if (!r.ok) return j(400, { error: 'change_failed', detail: r.detail })
    // A password change that leaves the old sessions alive has not changed
    // anything for whoever already had one.
    const dropped = deps.dropSessionsFor(r.summary.username)
    audit(req.actor, `changed password for "${username}" (${dropped} session(s) ended)`)
    return j(200, { ok: true, sessionsEnded: dropped })
  }

  if (path.startsWith('/admin/users/') && method === 'DELETE') {
    const username = decodeURIComponent(path.slice('/admin/users/'.length))
    const r = await deleteUser(deps.dataDir, username)
    if (!r.ok) return j(400, { error: 'delete_failed', detail: r.detail })
    deps.dropSessionsFor(r.summary.username)
    audit(req.actor, `deleted user "${username}"`)
    return j(200, { ok: true, username: r.summary.username })
  }

  // ── tokens ──────────────────────────────────────────────────────────────
  if (path === '/admin/tokens' && method === 'GET') {
    // An unreadable store must not render as an empty one: "you have no
    // tokens" is a sentence that sends an operator to mint replacements for
    // credentials that are still there.
    try {
      return j(200, { tokens: (await readTokens(deps.tokensFile)).map(summarise) })
    } catch (e) {
      return j(500, { error: 'tokens_unreadable', detail: (e as Error).message })
    }
  }

  if (path === '/admin/tokens' && method === 'POST') {
    const b = (req.body ?? {}) as { name?: unknown; role?: unknown; scopes?: unknown; expiresAt?: unknown }
    const role = b.role === 'admin' ? 'admin' : 'agent'
    let scopes: string[] | undefined
    if (b.scopes !== undefined) {
      if (!Array.isArray(b.scopes) || b.scopes.some((s) => typeof s !== 'string')) {
        return j(400, { error: 'invalid_scope', detail: 'scopes must be an array of scope names' })
      }
      scopes = b.scopes as string[]
    }
    const expiry = parseExpiresAt(b.expiresAt)
    if (!expiry.ok) return j(400, { error: 'invalid_expiry', detail: expiry.detail })
    const r = await createToken(deps.tokensFile, {
      name: String(b.name ?? ''),
      role,
      ...(scopes ? { scopes } : {}),
      ...(expiry.expiresAt ? { expiresAt: expiry.expiresAt } : {}),
    })
    if (!r.ok) {
      const error = r.detail.startsWith('unknown scope') || r.detail.startsWith('scopes must')
        ? 'invalid_scope'
        : 'invalid_token'
      return j(400, { error, detail: r.detail })
    }
    audit(req.actor, `created ${role} token "${r.summary.name}" scopes=${r.summary.scopes.join(',')}`)
    // The only time the secret is ever returned. There is no read-back route.
    return j(201, { token: r.token, summary: r.summary })
  }

  if (path.startsWith('/admin/tokens/') && method === 'DELETE') {
    const name = decodeURIComponent(path.slice('/admin/tokens/'.length))
    const r = await revokeToken(deps.tokensFile, name)
    if (!r.ok) return j(400, { error: 'revoke_failed', detail: r.detail })
    audit(req.actor, `revoked token "${name}"`)
    return j(200, { ok: true, name })
  }

  // ── health (full — panel session, not the public probe) ─────────────────
  if (path === '/admin/health' && method === 'GET') {
    return j(200, await deps.health())
  }

  // ── vault ───────────────────────────────────────────────────────────────
  if (path === '/admin/vault' && method === 'GET') {
    return j(200, deps.vaultState())
  }

  if (path === '/admin/vault/claim' && method === 'POST') {
    const state = deps.vaultState()
    if (state.readOnlyFlag) {
      // The flag is the operator's explicit instruction in the unit file. A
      // panel that could override it would make the unit a suggestion.
      return j(409, {
        error: 'pinned_read_only',
        detail:
          'Ten serwer jest na stałe tylko do odczytu. Zmień to w konfiguracji hosta i zrestartuj, zanim przejmiesz sejf.',
      })
    }
    if (state.writable) {
      // Already ours — do not rewrite the marker or warn about "previous owner".
      return j(200, {
        ok: true,
        previous: state.owner,
        owner: state.owner,
        alreadyOwner: true,
      })
    }
    const r = await deps.claimVault()
    audit(req.actor, `claimed vault (previous owner: ${r.previous ?? 'none'})`)
    return j(200, {
      ok: true,
      ...r,
      warning: r.previous
        ? `${r.previous} zacznie odmawiać zapisów do tego vaultu. Zsynchronizuj go, zanim cokolwiek jeszcze zapisze.`
        : undefined,
    })
  }

  // ── distill ─────────────────────────────────────────────────────────────
  if (path === '/admin/distill' && method === 'GET') {
    return j(200, deps.distill.status())
  }

  if (path === '/admin/distill' && method === 'POST') {
    const b = (req.body ?? {}) as {
      dryRun?: unknown
      conversations?: unknown
    }
    const dryRun = b.dryRun === true
    const conversations = Array.isArray(b.conversations) ? b.conversations : undefined
    const r = deps.distill.start({ dryRun, conversations })
    if (r.started) audit(req.actor, dryRun ? 'distill dry-run' : 'distill start')
    return j(r.started ? 202 : 409, r)
  }

  if (path === '/admin/distill/cancel' && method === 'POST') {
    const r = deps.distill.cancel()
    if (r.cancelled) audit(req.actor, 'distill cancel')
    return j(200, r)
  }

  // ── index ───────────────────────────────────────────────────────────────
  if (path === '/admin/reindex' && method === 'POST') {
    const r = deps.startReindex()
    if (r.started) audit(req.actor, 'started reindex')
    return j(r.started ? 202 : 200, r)
  }

  // ── skills and prompts ──────────────────────────────────────────────────
  //
  // POST everywhere, including the reads: the arguments are a filter, and
  // pathOnly reaches this function with the query string already stripped.
  if (path === '/admin/skills' && method === 'POST') {
    const root = deps.skillsRoot()
    if (!root) return j(503, { error: 'no_skills_root' })
    return j(200, JSON.parse(runListSkills(req.body, { skillsRoot: root })))
  }

  if (path === '/admin/skills/read' && method === 'POST') {
    const root = deps.skillsRoot()
    if (!root) return j(503, { error: 'no_skills_root' })
    return libraryResult(readSkill(root, str(req.body, 'path')))
  }

  if (path === '/admin/skills/write' && method === 'POST') {
    const root = deps.skillsRoot()
    if (!root) return j(503, { error: 'no_skills_root' })
    const rel = str(req.body, 'path')
    const r = writeSkill(root, rel, str(req.body, 'content'))
    if (!('error' in r) && !r.unchanged) audit(req.actor, `edited skill ${rel}`)
    return libraryResult(r)
  }

  if (path === '/admin/skills/create' && method === 'POST') {
    const root = deps.skillsRoot()
    if (!root) return j(503, { error: 'no_skills_root' })
    const dir = str(req.body, 'dir')
    const raw = (req.body as { files?: unknown } | null)?.files
    const files = Array.isArray(raw)
      ? raw
          .map((f) => f as { path?: unknown; content?: unknown })
          .filter((f) => typeof f?.path === 'string' && typeof f?.content === 'string')
          .map((f) => ({ path: f.path as string, content: f.content as string }))
      : []
    const r = createSkillPackage(root, dir, files)
    if (!('error' in r)) audit(req.actor, `created skill ${dir} (${r.files} files)`)
    return libraryResult(r)
  }

  if (path === '/admin/skills/delete' && method === 'POST') {
    const root = deps.skillsRoot()
    if (!root) return j(503, { error: 'no_skills_root' })
    const rel = str(req.body, 'path')
    const r = deleteSkill(root, rel)
    // Audited before the reply: a deletion is the one thing here that leaves no
    // trace of itself in the vault afterwards.
    if (!('error' in r)) audit(req.actor, `deleted skill ${rel}`)
    return libraryResult(r)
  }

  if (path === '/admin/prompts' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    return j(200, { prompts: listPrompts(root) })
  }

  if (path === '/admin/prompts/read' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    return libraryResult(readPrompt(root, str(req.body, 'name')))
  }

  if (path === '/admin/prompts/create' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    const name = str(req.body, 'name')
    const r = createPrompt(root, name, str(req.body, 'content'))
    if (!('error' in r)) audit(req.actor, `created prompt ${name}`)
    return libraryResult(r)
  }

  if (path === '/admin/prompts/write' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    const name = str(req.body, 'name')
    const r = writePrompt(root, name, str(req.body, 'content'))
    if (!('error' in r) && !r.unchanged) audit(req.actor, `edited prompt ${name}`)
    return libraryResult(r)
  }

  if (path === '/admin/prompts/delete' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    const name = str(req.body, 'name')
    const r = deletePrompt(root, name)
    if (!('error' in r)) audit(req.actor, `deleted prompt ${name}`)
    return libraryResult(r)
  }

  // ── agent inbox (review) ────────────────────────────────────────────────
  //
  // Agents append through MCP. This is the only door that promotes an item
  // into the searchable vault, or deletes it. inbox:review, not inbox:write.
  if (path === '/admin/inbox' && method === 'GET') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    return j(200, { items: await listInbox(root) })
  }

  if (path === '/admin/inbox/accept' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    const b = (req.body ?? {}) as { id?: unknown; dest?: unknown }
    const dest = b.dest === 'notes' || b.dest === 'sessions' ? b.dest : null
    if (!dest) return j(400, { error: 'invalid_dest', detail: 'dest must be notes or sessions' })
    const r = await acceptInbox(root, String(b.id ?? ''), dest)
    if (!r.ok) return j(r.error === 'not_found' ? 404 : 400, r)
    let indexed = false
    if (deps.indexAccepted) {
      try {
        await deps.indexAccepted(join(root, r.path), r.text)
        indexed = true
      } catch (e) {
        audit(req.actor, `inbox accept index failed: ${(e as Error).message}`)
      }
    }
    audit(req.actor, `accepted inbox ${r.id} → ${r.path}`)
    return j(200, { ok: true, id: r.id, path: r.path, indexed })
  }

  if (path === '/admin/inbox/discard' && method === 'POST') {
    const root = deps.vaultRoot()
    if (!root) return j(503, { error: 'no_vault' })
    const b = (req.body ?? {}) as { id?: unknown }
    const r = await discardInbox(root, String(b.id ?? ''))
    if (!r.ok) return j(r.error === 'not_found' ? 404 : 400, r)
    audit(req.actor, `discarded inbox ${r.id}`)
    return j(200, { ok: true, id: r.id })
  }

  return j(404, { error: 'not_found' })
}

function str(body: unknown, key: string): string {
  if (!body || typeof body !== 'object') return ''
  const v = (body as Record<string, unknown>)[key]
  return typeof v === 'string' ? v : ''
}

/** A refused path is 400 and a missing file is 404 — the caller acts on each differently. */
function libraryResult<T extends object>(r: T | LibraryError): AdminResponse {
  if (!('error' in r)) return j(200, r)
  const e = r as LibraryError
  const status =
    e.error === 'bad-path'
      ? 400
      : e.error === 'not-found'
        ? 404
        : e.error === 'conflict'
          ? 409
          : e.error === 'too-large'
            ? 413
            : 500
  return j(status, e)
}

/** Read a bounded JSON body; anything larger is refused rather than buffered. */
export async function readAdminBody(req: IncomingMessage, limit = 64 * 1024): Promise<unknown> {
  if (req.method === 'GET' || req.method === 'DELETE') return null
  const chunks: Buffer[] = []
  let total = 0
  for await (const c of req) {
    total += (c as Buffer).length
    if (total > limit) throw new Error('body too large')
    chunks.push(c as Buffer)
  }
  if (total === 0) return null
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function sendAdmin(res: ServerResponse, r: AdminResponse): void {
  res.statusCode = r.status
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(r.body))
}
