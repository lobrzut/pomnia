// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Copy agent session notes into the distill inbox.
 *
 * checkpoint_session and save_conversation already land in the vault
 * (`sessions/checkpoints/*.md`, `sessions/*.md`). Distill only reads
 * `state/distill-inbox/*.json`, so those notes never became distilled notes.
 * This step bridges the two. It is off until the operator opts in.
 *
 * The first run writes `state/distill-session-feed.json` with `armedAt` and
 * does not enqueue anything older than that instant. A few thousand historical
 * checkpoints therefore stay where they are. `--backfill-days N` (or
 * BRAIN_DISTILL_BACKFILL_DAYS) additionally considers files whose mtime falls
 * inside the last N days, still under the per-run cap.
 *
 * Identity is the sha256 of the vault-relative path. The distill ledger and a
 * file already sitting in the inbox both mean "this session is already in
 * the pipeline" — a second run does not write a second inbox file. A session
 * that was archived out of the inbox and is not in the ledger yet (the run
 * died before the ledger write) is enqueued again; deploy replaces a note
 * with the same session id rather than stacking a second one.
 *
 * Session bodies are data. This module reads only the two session folders and
 * writes only the inbox plus the marker. It does not touch skills/, prompts/,
 * USER.md or AGENTS.md.
 */

import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'

import { isWorthDistilling } from './engine.js'
import { DISTILL_INBOX_REL, parseConversation } from './inbox.js'
import { loadLedger, ownerProcessed } from './ledgerStore.js'
import type { DistillConversation, DistillMessage, DistillRole } from './types.js'

export const SESSION_FEED_STATE_REL = 'state/distill-session-feed.json' as const
export const DEFAULT_ENQUEUE_CAP = 20
export const MAX_ENQUEUE_CAP = 500
export const MAX_BACKFILL_DAYS = 3650

const DAY_MS = 24 * 60 * 60 * 1000

export interface SessionFeedInput {
  vaultRoot: string
  /** New inbox files per run. 0 enqueues nothing but still arms the marker. */
  cap: number
  /** 0 = only files at or after armedAt. N = also files with mtime in the last N days. */
  backfillDays: number
  /** Clock for arming and the backfill window. Tests pass a fixed instant. */
  now?: Date
}

export interface SessionFeedResult {
  armedAt: string
  backfillDays: number
  enqueued: number
  alreadyQueued: number
  alreadyDistilled: number
  skippedShort: number
  outsideWindow: number
  capped: number
}

interface FeedMarker {
  schemaVersion: 1
  armedAt: string
}

interface ListedNote {
  rel: string
  abs: string
  mtimeMs: number
}

/** Stable distill id for a session note. The path is the session; the bytes are not. */
export function sessionFeedId(relPath: string): string {
  return createHash('sha256').update(`pomnia-session-feed\0${relPath}`).digest('hex')
}

export function formatSessionFeedLine(r: SessionFeedResult): string {
  return (
    `[pomnia-core] session feed — enqueued=${r.enqueued} already=${r.alreadyQueued} ` +
    `distilled=${r.alreadyDistilled} short=${r.skippedShort} outside=${r.outsideWindow} ` +
    `capped=${r.capped} armedAt=${r.armedAt} backfillDays=${r.backfillDays}`
  )
}

/**
 * One session note as a distill conversation.
 *
 * The distill gate wants three messages and 200 characters, because it was
 * written for chats ("hi" / "yo" must not spend a night on the CPU). A
 * checkpoint is one document. When it is long enough, the body is split into
 * real sections so the gate sees the text it already has, not padding.
 */
export function sessionNoteToConversation(
  rel: string,
  raw: string,
  updatedAt: string,
): DistillConversation | null {
  if (!isSessionNoteRel(rel)) return null
  const { front, body } = splitFrontmatter(raw)
  const text = body.trim()
  if (!text) return null
  const source = cleanToken(front.source) || 'session'
  const title = cleanLine(front.project) || heading(text) || rel
  return {
    id: sessionFeedId(rel),
    source,
    title,
    createdAt: /^\d{4}-\d{2}-\d{2}/.test(front.date ?? '') ? front.date : undefined,
    updatedAt,
    messages: toMessages(text),
  }
}

export async function enqueueSessionFeed(input: SessionFeedInput): Promise<SessionFeedResult> {
  const now = input.now ?? new Date()
  const cap = clampInt(input.cap, 0, MAX_ENQUEUE_CAP)
  const backfillDays = clampInt(input.backfillDays, 0, MAX_BACKFILL_DAYS)
  const marker = await loadOrArm(input.vaultRoot, now)
  const windowStart = windowStartMs(marker.armedAt, backfillDays, now)

  const result: SessionFeedResult = {
    armedAt: marker.armedAt,
    backfillDays,
    enqueued: 0,
    alreadyQueued: 0,
    alreadyDistilled: 0,
    skippedShort: 0,
    outsideWindow: 0,
    capped: 0,
  }

  const listed = await listSessionNotes(input.vaultRoot)
  const eligible: ListedNote[] = []
  for (const note of listed) {
    if (note.mtimeMs < windowStart) result.outsideWindow++
    else eligible.push(note)
  }
  eligible.sort((a, b) => a.mtimeMs - b.mtimeMs || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))

  const ledger = ownerProcessed(await loadLedger(input.vaultRoot))
  const queued = await inboxIds(input.vaultRoot)

  for (const note of eligible) {
    const id = sessionFeedId(note.rel)
    if (ledger[id]) {
      result.alreadyDistilled++
      continue
    }
    if (queued.has(id)) {
      result.alreadyQueued++
      continue
    }
    let raw: string
    try {
      raw = await fs.readFile(note.abs, 'utf8')
    } catch {
      continue
    }
    const conv = sessionNoteToConversation(note.rel, raw, new Date(note.mtimeMs).toISOString())
    if (!conv || !isWorthDistilling(conv)) {
      result.skippedShort++
      continue
    }
    if (result.enqueued >= cap) {
      result.capped++
      continue
    }
    await writeInboxFile(input.vaultRoot, note.mtimeMs, conv)
    queued.add(id)
    result.enqueued++
  }

  return result
}

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, Math.floor(n)))
}

function windowStartMs(armedAt: string, backfillDays: number, now: Date): number {
  const armed = Date.parse(armedAt)
  if (backfillDays <= 0) return armed
  return Math.min(armed, now.getTime() - backfillDays * DAY_MS)
}

async function loadOrArm(vaultRoot: string, now: Date): Promise<FeedMarker> {
  const path = join(vaultRoot, SESSION_FEED_STATE_REL)
  try {
    const parsed = JSON.parse(await fs.readFile(path, 'utf8')) as { armedAt?: unknown }
    if (typeof parsed.armedAt === 'string' && !Number.isNaN(Date.parse(parsed.armedAt))) {
      return { schemaVersion: 1, armedAt: parsed.armedAt }
    }
  } catch {
    /* first run, or a marker that is not ours — arm below */
  }
  const marker: FeedMarker = { schemaVersion: 1, armedAt: now.toISOString() }
  await fs.mkdir(join(vaultRoot, 'state'), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  await fs.writeFile(tmp, JSON.stringify(marker, null, 2) + '\n', 'utf8')
  await fs.rename(tmp, path)
  return marker
}

/** sessions/*.md and sessions/checkpoints/*.md. Nothing else in the vault. */
async function listSessionNotes(vaultRoot: string): Promise<ListedNote[]> {
  const out: ListedNote[] = []
  await collect(vaultRoot, 'sessions', out)
  await collect(vaultRoot, 'sessions/checkpoints', out)
  return out
}

async function collect(vaultRoot: string, dirRel: string, out: ListedNote[]): Promise<void> {
  let entries
  try {
    entries = await fs.readdir(join(vaultRoot, dirRel), { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.includes('/') || entry.name.includes('\\')) continue
    if (entry.isSymbolicLink()) continue
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue
    const rel = `${dirRel}/${entry.name}`
    if (!isSessionNoteRel(rel)) continue
    const abs = join(vaultRoot, dirRel, entry.name)
    let st
    try {
      st = await fs.lstat(abs)
    } catch {
      continue
    }
    if (st.isSymbolicLink() || !st.isFile()) continue
    out.push({ rel, abs, mtimeMs: st.mtimeMs })
  }
}

function isSessionNoteRel(rel: string): boolean {
  if (rel.includes('..') || rel.includes('\\')) return false
  const under = (prefix: string): boolean => {
    if (!rel.startsWith(prefix)) return false
    const base = rel.slice(prefix.length)
    return base.endsWith('.md') && base.length > 3 && !base.includes('/') && !base.startsWith('.')
  }
  return under('sessions/checkpoints/') || under('sessions/')
}

async function inboxIds(vaultRoot: string): Promise<Set<string>> {
  const ids = new Set<string>()
  const dir = join(vaultRoot, DISTILL_INBOX_REL)
  let names: string[]
  try {
    names = await fs.readdir(dir)
  } catch {
    return ids
  }
  for (const name of names) {
    if (!name.endsWith('.json') || name.includes('/') || name.includes('\\')) continue
    try {
      const conv = parseConversation(JSON.parse(await fs.readFile(join(dir, name), 'utf8')))
      if (conv) ids.add(conv.id)
    } catch {
      /* a bad file stays where a person left it; it is not a session id */
    }
  }
  return ids
}

async function writeInboxFile(
  vaultRoot: string,
  mtimeMs: number,
  conv: DistillConversation,
): Promise<void> {
  const dir = join(vaultRoot, DISTILL_INBOX_REL)
  await fs.mkdir(dir, { recursive: true })
  const dest = join(dir, inboxFileName(mtimeMs, conv.id))
  const tmp = `${dest}.${process.pid}.tmp`
  await fs.writeFile(tmp, JSON.stringify(conv) + '\n', 'utf8')
  await fs.rename(tmp, dest)
}

function inboxFileName(mtimeMs: number, id: string): string {
  const d = new Date(mtimeMs)
  const p = (n: number): string => String(n).padStart(2, '0')
  const stamp =
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
    `T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
  return `${stamp}_${id.slice(0, 16)}.json`
}

function splitFrontmatter(raw: string): { front: Record<string, string>; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!m) return { front: {}, body: raw }
  const front: Record<string, string> = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/)
    if (kv) front[kv[1]] = kv[2].trim()
  }
  return { front, body: raw.slice(m[0].length) }
}

function toMessages(body: string): DistillMessage[] {
  const parts = messageParts(body)
  const roles: DistillRole[] = ['user', 'assistant']
  return parts.map((text, i) => ({ role: roles[i % 2], text }))
}

/**
 * Prefer the note's own sections. Fall back to paragraphs, then to three
 * slices of the same text, so a long checkpoint without headings still
 * clears the three-message gate.
 */
function messageParts(body: string): string[] {
  const sections = body
    .split(/\n(?=## )/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (sections.length >= 3) return sections
  const paras = body
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (paras.length >= 3) return paras
  const text = body.trim()
  if (text.length < 200) return text ? [text] : []
  const size = Math.ceil(text.length / 3)
  return [text.slice(0, size), text.slice(size, size * 2), text.slice(size * 2)].filter(Boolean)
}

function heading(body: string): string {
  const line = body.split(/\r?\n/).find((l) => l.startsWith('# '))
  return line ? cleanLine(line.replace(/^#+\s*/, '')) : ''
}

function cleanLine(s: string | undefined): string {
  return (s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
}

function cleanToken(s: string | undefined): string {
  return (s ?? '').replace(/[^\w.:-]+/g, '').slice(0, 80)
}
