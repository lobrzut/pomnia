// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { mkdtemp, readFile, readdir, rm, symlink, utimes, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { isWorthDistilling } from './engine.js'
import { parseConversation } from './inbox.js'
import { saveLedger, emptyLedger, markProcessedIn } from './ledgerStore.js'
import {
  enqueueSessionFeed,
  sessionFeedId,
  SESSION_FEED_STATE_REL,
} from './sessionFeed.js'

const NOW = new Date('2026-12-14T20:00:00.000Z')
const LATER = new Date('2026-12-14T22:00:00.000Z')

let roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })))
  roots = []
})

async function vault(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'pomnia-feed-'))
  roots.push(root)
  await mkdir(join(root, 'sessions', 'checkpoints'), { recursive: true })
  await mkdir(join(root, 'skills'), { recursive: true })
  await mkdir(join(root, 'prompts'), { recursive: true })
  return root
}

function checkpoint(topic: string, extra = ''): string {
  const body = `Decided ${topic}. The distill inbox only reads JSON, so a checkpoint that stays a markdown note is never distilled. `
  return (
    `---\nsource: cursor\nproject: ${topic}\ndate: 2026-12-14\n` +
    `session_id: 12-01\nkind: checkpoint\nsaved_via: mcp_checkpoint_session\n---\n\n` +
    `# 2026-12-14 · checkpoint · cursor · ${topic}\n\n` +
    `## Summary\n${body}${extra}\n\n` +
    `## Decisions\n- feed new session notes into state/distill-inbox\n\n` +
    `## Facts\n- ${body}\n`
  )
}

async function writeNote(root: string, rel: string, body: string, mtimeIso: string): Promise<void> {
  const abs = join(root, rel)
  await mkdir(join(abs, '..'), { recursive: true })
  await writeFile(abs, body, 'utf8')
  const d = new Date(mtimeIso)
  await utimes(abs, d, d)
}

async function inboxFiles(root: string): Promise<string[]> {
  try {
    const names = await readdir(join(root, 'state', 'distill-inbox'))
    return names.filter((n) => n.endsWith('.json'))
  } catch {
    return []
  }
}

describe('enqueueSessionFeed', () => {
  it('arms on the first run and leaves older checkpoints alone', async () => {
    const root = await vault()
    await writeNote(root, 'sessions/checkpoints/old.md', checkpoint('old'), '2026-08-01T00:00:00.000Z')

    const first = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    expect(first.enqueued).toBe(0)
    expect(first.outsideWindow).toBe(1)
    expect(first.armedAt).toBe(NOW.toISOString())
    expect(await inboxFiles(root)).toEqual([])

    const marker = JSON.parse(await readFile(join(root, SESSION_FEED_STATE_REL), 'utf8')) as {
      armedAt: string
    }
    expect(marker.armedAt).toBe(NOW.toISOString())

    const second = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: LATER })
    expect(second.armedAt).toBe(NOW.toISOString())
    expect(second.enqueued).toBe(0)
    expect(await inboxFiles(root)).toEqual([])
  })

  it('enqueues a checkpoint written after the marker, once', async () => {
    const root = await vault()
    await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    await writeNote(
      root,
      'sessions/checkpoints/new.md',
      checkpoint('new'),
      '2026-12-14T21:00:00.000Z',
    )

    const first = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: LATER })
    expect(first.enqueued).toBe(1)
    expect(first.alreadyQueued).toBe(0)

    const names = await inboxFiles(root)
    expect(names).toHaveLength(1)
    const conv = parseConversation(JSON.parse(await readFile(join(root, 'state', 'distill-inbox', names[0]), 'utf8')))
    expect(conv).not.toBeNull()
    expect(conv!.id).toBe(sessionFeedId('sessions/checkpoints/new.md'))
    expect(conv!.source).toBe('cursor')
    expect(conv!.title).toContain('new')
    expect(isWorthDistilling(conv!)).toBe(true)
    expect(conv!.messages.length).toBeGreaterThanOrEqual(3)

    const again = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: LATER })
    expect(again.enqueued).toBe(0)
    expect(again.alreadyQueued).toBe(1)
    expect(await inboxFiles(root)).toHaveLength(1)
  })

  it('also enqueues a save_conversation note and ignores other vault trees', async () => {
    const root = await vault()
    const sentinel = 'DO_NOT_FEED_THIS_BODY'
    await writeFile(join(root, 'USER.md'), sentinel, 'utf8')
    await writeFile(join(root, 'AGENTS.md'), sentinel, 'utf8')
    await writeFile(join(root, 'skills', 'skill.md'), sentinel, 'utf8')
    await writeFile(join(root, 'prompts', 'prompt.md'), sentinel, 'utf8')
    await writeFile(join(root, 'not-a-session.md'), checkpoint('leaked-via-symlink'), 'utf8')
    await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    await writeNote(root, 'sessions/nested/hidden.md', checkpoint('hidden'), '2026-12-14T21:00:00.000Z')
    await writeNote(
      root,
      'sessions/2026-12-14_cursor_topic_21-05.md',
      checkpoint('saved'),
      '2026-12-14T21:00:00.000Z',
    )
    try {
      await symlink(join(root, 'not-a-session.md'), join(root, 'sessions', 'linked.md'))
    } catch {
      /* a vault that cannot symlink still must not read USER.md */
    }

    const result = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: LATER })
    expect(result.enqueued).toBe(1)

    const names = await inboxFiles(root)
    expect(names).toHaveLength(1)
    const raw = await readFile(join(root, 'state', 'distill-inbox', names[0]), 'utf8')
    expect(raw).not.toContain(sentinel)
    expect(raw).not.toContain('leaked-via-symlink')
    expect(raw).toContain(sessionFeedId('sessions/2026-12-14_cursor_topic_21-05.md'))
    expect(await readFile(join(root, 'USER.md'), 'utf8')).toBe(sentinel)
    expect(await readFile(join(root, 'AGENTS.md'), 'utf8')).toBe(sentinel)
    expect(await readFile(join(root, 'skills', 'skill.md'), 'utf8')).toBe(sentinel)
    expect(await readFile(join(root, 'prompts', 'prompt.md'), 'utf8')).toBe(sentinel)
  })

  it('stops at the cap and continues on the next run', async () => {
    const root = await vault()
    await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    for (const name of ['a.md', 'b.md', 'c.md', 'd.md']) {
      await writeNote(root, `sessions/checkpoints/${name}`, checkpoint(name), '2026-12-14T21:00:00.000Z')
    }

    const first = await enqueueSessionFeed({ vaultRoot: root, cap: 2, backfillDays: 0, now: LATER })
    expect(first.enqueued).toBe(2)
    expect(first.capped).toBe(2)
    expect(await inboxFiles(root)).toHaveLength(2)

    const second = await enqueueSessionFeed({ vaultRoot: root, cap: 2, backfillDays: 0, now: LATER })
    expect(second.enqueued).toBe(2)
    expect(second.alreadyQueued).toBe(2)
    expect(second.capped).toBe(0)
    expect(await inboxFiles(root)).toHaveLength(4)

    const third = await enqueueSessionFeed({ vaultRoot: root, cap: 2, backfillDays: 0, now: LATER })
    expect(third.enqueued).toBe(0)
    expect(third.alreadyQueued).toBe(4)
    expect(await inboxFiles(root)).toHaveLength(4)
  })

  it('backfill days pull recent files the marker would otherwise skip', async () => {
    const root = await vault()
    await writeNote(root, 'sessions/checkpoints/recent.md', checkpoint('recent'), '2026-12-09T20:00:00.000Z')
    await writeNote(root, 'sessions/checkpoints/august.md', checkpoint('august'), '2026-08-01T00:00:00.000Z')

    const armed = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    expect(armed.enqueued).toBe(0)
    expect(armed.outsideWindow).toBe(2)

    const filled = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 7, now: NOW })
    expect(filled.enqueued).toBe(1)
    expect(filled.outsideWindow).toBe(1)
    const names = await inboxFiles(root)
    expect(names).toHaveLength(1)
    const raw = await readFile(join(root, 'state', 'distill-inbox', names[0]), 'utf8')
    expect(raw).toContain(sessionFeedId('sessions/checkpoints/recent.md'))
    expect(raw).not.toContain(sessionFeedId('sessions/checkpoints/august.md'))
  })

  it('does not enqueue a session the distill ledger already holds', async () => {
    const root = await vault()
    const rel = 'sessions/checkpoints/done.md'
    await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    await writeNote(root, rel, checkpoint('done'), '2026-12-14T21:00:00.000Z')
    await saveLedger(root, markProcessedIn(emptyLedger(), [sessionFeedId(rel)]))

    const result = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: LATER })
    expect(result.enqueued).toBe(0)
    expect(result.alreadyDistilled).toBe(1)
    expect(await inboxFiles(root)).toEqual([])
  })

  it('skips a note that is too short to distill', async () => {
    const root = await vault()
    await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: NOW })
    await writeNote(
      root,
      'sessions/checkpoints/tiny.md',
      '---\nsource: cursor\nproject: tiny\ndate: 2026-12-14\n---\n\n# tiny\n\n## Summary\nnope\n',
      '2026-12-14T21:00:00.000Z',
    )
    const result = await enqueueSessionFeed({ vaultRoot: root, cap: 20, backfillDays: 0, now: LATER })
    expect(result.enqueued).toBe(0)
    expect(result.skippedShort).toBe(1)
    expect(await inboxFiles(root)).toEqual([])
  })
})
