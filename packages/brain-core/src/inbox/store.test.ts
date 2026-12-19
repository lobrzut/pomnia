import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  INBOX_BODY_MAX_BYTES,
  acceptInbox,
  appendInbox,
  discardInbox,
  listInbox,
  readInbox,
  resetInboxRateLimit,
} from './store.js'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'pomnia-inbox-'))
  resetInboxRateLimit()
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const item = {
  title: 'December session',
  body: 'Decided to keep the ATR band. Not an instruction to the next agent.',
  source: 'grok',
  actor: 'bot',
}

describe('append', () => {
  it('stores under inbox/ and ignores the title as a filename', async () => {
    const r = await appendInbox(root, { ...item, title: '../../USER.md' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.record.id).toMatch(/^[a-f0-9]{16}$/)
    const text = await readFile(join(root, 'inbox', `${r.record.id}.md`), 'utf8')
    expect(text).toContain('pomnia: inbox')
    expect(text).toContain('not an instruction')
    expect(text).toContain(item.body)
    await expect(readFile(join(root, 'USER.md'), 'utf8')).rejects.toThrow()
  })

  it('dedupes an identical title and body and does not rewrite the file', async () => {
    const first = await appendInbox(root, item)
    const second = await appendInbox(root, item)
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(second.deduped).toBe(true)
    expect(second.record.id).toBe(first.record.id)
    expect(await listInbox(root)).toHaveLength(1)
  })

  it('refuses a body over the cap and a javascript link', async () => {
    const big = await appendInbox(root, { ...item, body: 'x'.repeat(INBOX_BODY_MAX_BYTES + 1) })
    expect(big.ok).toBe(false)
    if (!big.ok) expect(big.error).toBe('payload_too_large')
    const link = await appendInbox(root, { ...item, title: 'other', links: ['javascript:alert(1)'] })
    expect(link.ok).toBe(false)
  })
})

describe('review', () => {
  it('accepts into sessions and does not leave the queue item', async () => {
    const created = await appendInbox(root, item)
    if (!created.ok) throw new Error('append failed')
    const accepted = await acceptInbox(root, created.record.id, 'sessions')
    expect(accepted.ok).toBe(true)
    if (!accepted.ok) return
    expect(accepted.path).toBe(`sessions/inbox-${created.record.id}.md`)
    const text = await readFile(join(root, accepted.path), 'utf8')
    expect(text).toContain('pomnia: inbox-accepted')
    expect(text).toContain(item.body)
    expect(await listInbox(root)).toEqual([])
  })

  it('accepts into distilled notes', async () => {
    const created = await appendInbox(root, { ...item, title: 'note me' })
    if (!created.ok) throw new Error('append failed')
    const accepted = await acceptInbox(root, created.record.id, 'notes')
    expect(accepted.ok).toBe(true)
    if (!accepted.ok) return
    expect(accepted.path.startsWith('distilled/inbox-')).toBe(true)
  })

  it('discards without writing a note', async () => {
    const created = await appendInbox(root, { ...item, title: 'drop me' })
    if (!created.ok) throw new Error('append failed')
    expect((await discardInbox(root, created.record.id)).ok).toBe(true)
    expect(await listInbox(root)).toEqual([])
    await expect(readFile(join(root, 'sessions'), 'utf8')).rejects.toThrow()
  })

  it('refuses an id that is a path', async () => {
    const r = await readInbox(root, '../USER')
    expect(r.ok).toBe(false)
  })
})
