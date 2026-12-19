// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Talk to the skills and prompts on the server.
 *
 * All of it goes through `/admin/*` with the admin token, which is held in
 * main and never handed to the renderer. The previous route was
 * `/sync/manifest` — replication — and it cost a minute and 2.8 MB to draw a
 * list of names.
 *
 * Every failure has to arrive as something the window can explain. A token
 * that has been revoked or rotated is the ordinary case here, not an
 * exceptional one: the server answers 401, and "the server did not answer" is
 * both wrong and unactionable. So the HTTP status becomes a reason before it
 * leaves this file, and a 404 on a route that exists in 0.1.80 is reported as
 * an old server rather than as a mystery.
 */

import { brainBaseUrl } from '@core/brain/brainTarget.js'
import {
  isSafePromptName,
  isSafeSkillRel,
  promptsFromResponse,
  REMOTE_SKILLS_PAGE_LIMIT,
  rowsFromResponse,
  summaryFromResponse,
  type RemoteLibraryError,
  type RemotePrompt,
  type RemoteSkillRow,
  type RemoteSkillsSummary,
} from '@core/brain/remoteSkills.js'

export type LibraryResult<T> = T | { error: RemoteLibraryError; detail: string }

class HttpError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(detail)
  }
}

async function post(
  base: string,
  path: string,
  token: string,
  body: unknown,
  timeoutMs = 30_000,
): Promise<unknown> {
  const r = await fetch(`${brainBaseUrl(base)}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await r.text()
  if (!r.ok) throw new HttpError(r.status, text ? text.slice(0, 300) : `HTTP ${r.status}`)
  return text ? JSON.parse(text) : {}
}

/**
 * Turn a failure into something the window can put in front of the user.
 *
 * 401 and 403 are the two that matter. A token stops working for ordinary
 * reasons — it was rotated, it was revoked, it was an agent token all along —
 * and each has an obvious next step, which the user can only take if we say
 * which one happened.
 */
/** The server's JSON error, when the body is one. A sliced or HTML body is not. */
function libraryBody(text: string): { error?: string; detail?: string } | null {
  try {
    const v = JSON.parse(text) as { error?: unknown; detail?: string }
    if (!v || typeof v !== 'object') return null
    return {
      error: typeof v.error === 'string' ? v.error : undefined,
      detail: typeof v.detail === 'string' ? v.detail : undefined,
    }
  } catch {
    return null
  }
}

function reason(e: unknown): { error: RemoteLibraryError; detail: string } {
  if (e instanceof HttpError) {
    const body = libraryBody(e.message)
    const detail = body?.detail || e.message
    // 409 is a name that already exists. A missing *route* is also 404, and
    // that one means an old server; a library `not-found` says which file.
    if (e.status === 409 || body?.error === 'conflict') return { error: 'conflict', detail }
    if (body?.error === 'not-found') return { error: 'not-found', detail }
    if (e.status === 401 || e.status === 403) return { error: 'unauthorized', detail: e.message }
    if (e.status === 404) return { error: 'server-too-old', detail: e.message }
    if (e.status === 400) return { error: 'unsafe-path', detail }
  }
  return { error: 'failed', detail: (e as Error)?.message ?? String(e) }
}

function guard(url?: string, token?: string): { error: RemoteLibraryError; detail: string } | null {
  if (!url?.trim()) return { error: 'no-target', detail: 'no brain server configured' }
  if (!token?.trim()) {
    return { error: 'no-token', detail: 'reading and writing skills needs an admin token' }
  }
  return null
}

export async function listRemoteSkills(
  url?: string,
  token?: string,
): Promise<LibraryResult<RemoteSkillsSummary>> {
  const bad = guard(url, token)
  if (bad) return bad
  try {
    return summaryFromResponse(await post(url!, '/admin/skills', token!.trim(), {}))
  } catch (e) {
    return reason(e)
  }
}

export async function listRemoteSkillsIn(
  opts: { category?: string; query?: string; offset?: number },
  url?: string,
  token?: string,
): Promise<LibraryResult<{ rows: RemoteSkillRow[]; total: number; nextOffset?: number }>> {
  const bad = guard(url, token)
  if (bad) return bad
  try {
    return rowsFromResponse(
      await post(url!, '/admin/skills', token!.trim(), {
        category: opts.category,
        query: opts.query,
        offset: opts.offset ?? 0,
        limit: REMOTE_SKILLS_PAGE_LIMIT,
      }),
    )
  } catch (e) {
    return reason(e)
  }
}

export async function readRemoteSkill(
  path: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ path: string; content: string }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafeSkillRel(path)) return { error: 'unsafe-path', detail: path }
  try {
    const r = (await post(url!, '/admin/skills/read', token!.trim(), { path })) as { content?: string }
    return { path, content: r?.content ?? '' }
  } catch (e) {
    return reason(e)
  }
}

export async function writeRemoteSkill(
  path: string,
  content: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ path: string; unchanged: boolean }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafeSkillRel(path)) return { error: 'unsafe-path', detail: path }
  try {
    const r = (await post(url!, '/admin/skills/write', token!.trim(), { path, content })) as {
      unchanged?: boolean
    }
    return { path, unchanged: r?.unchanged === true }
  } catch (e) {
    return reason(e)
  }
}

/**
 * Create a whole skill on the server in one call.
 *
 * Mini holds no vault, so a book it turned into a skill has nowhere local to
 * live. The write door refuses to create by design; this is the separate door
 * that may, and the server refuses rather than merging into an existing skill.
 */
export async function createRemoteSkill(
  dir: string,
  files: { path: string; content: string }[],
  url?: string,
  token?: string,
): Promise<LibraryResult<{ path: string; files: number }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafeSkillRel(`${dir}/SKILL.md`)) return { error: 'unsafe-path', detail: dir }
  try {
    const r = (await post(url!, '/admin/skills/create', token!.trim(), { dir, files }, 120_000)) as {
      path?: string
      files?: number
    }
    return { path: r?.path ?? dir, files: r?.files ?? files.length }
  } catch (e) {
    return reason(e)
  }
}

export async function deleteRemoteSkill(
  path: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ path: string }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafeSkillRel(path)) return { error: 'unsafe-path', detail: path }
  try {
    await post(url!, '/admin/skills/delete', token!.trim(), { path })
    return { path }
  } catch (e) {
    return reason(e)
  }
}

export async function listRemotePrompts(
  url?: string,
  token?: string,
): Promise<LibraryResult<{ prompts: RemotePrompt[] }>> {
  const bad = guard(url, token)
  if (bad) return bad
  try {
    return { prompts: promptsFromResponse(await post(url!, '/admin/prompts', token!.trim(), {})) }
  } catch (e) {
    return reason(e)
  }
}

export async function readRemotePrompt(
  name: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ name: string; content: string }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafePromptName(name)) return { error: 'unsafe-path', detail: name }
  try {
    const r = (await post(url!, '/admin/prompts/read', token!.trim(), { name })) as { content?: string }
    return { name, content: r?.content ?? '' }
  } catch (e) {
    return reason(e)
  }
}

export async function writeRemotePrompt(
  name: string,
  content: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ name: string; unchanged: boolean; created: boolean }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafePromptName(name)) return { error: 'unsafe-path', detail: name }
  try {
    const r = (await post(url!, '/admin/prompts/write', token!.trim(), { name, content })) as {
      unchanged?: boolean
      created?: boolean
    }
    return { name, unchanged: r?.unchanged === true, created: r?.created === true }
  } catch (e) {
    return reason(e)
  }
}

/**
 * Create a prompt. This is not the edit door: an existing name comes back as
 * `conflict` and the server does not write. The token stays in the
 * Authorization header; it is not put in the body or the error detail.
 */
export async function createRemotePrompt(
  name: string,
  content: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ name: string; created: boolean }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafePromptName(name)) return { error: 'unsafe-path', detail: name }
  try {
    const r = (await post(url!, '/admin/prompts/create', token!.trim(), { name, content })) as {
      created?: boolean
    }
    return { name, created: r?.created === true }
  } catch (e) {
    return reason(e)
  }
}

export async function deleteRemotePrompt(
  name: string,
  url?: string,
  token?: string,
): Promise<LibraryResult<{ name: string }>> {
  const bad = guard(url, token)
  if (bad) return bad
  if (!isSafePromptName(name)) return { error: 'unsafe-path', detail: name }
  try {
    await post(url!, '/admin/prompts/delete', token!.trim(), { name })
    return { name }
  } catch (e) {
    return reason(e)
  }
}
