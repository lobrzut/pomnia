// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * MCP inbox tools.
 *
 * Agents append. They do not list a way to overwrite, delete, or accept.
 * Accepting is /admin/inbox and requires inbox:review, which an agent token
 * does not have. The body is data: it is not loaded as a skill and it is
 * not merged into USER.md.
 */

import { appendInbox, listInbox, readInbox } from '../../inbox/store.js'

export const inboxAppendSchema = {
  type: 'object' as const,
  properties: {
    title: { type: 'string', description: 'Short title. Stored as data, not used as a filename.' },
    body: {
      type: 'string',
      description:
        'Markdown body, at most 32 KiB. Stored as data under vault/inbox/. Not promoted into skills, prompts, or USER.md.',
    },
    source: { type: 'string', description: 'Agent name, for the reviewer. The token name is recorded separately.' },
    tags: { type: 'array', items: { type: 'string' }, description: 'Up to 8 short tags.' },
    links: { type: 'array', items: { type: 'string' }, description: 'Up to 8 http(s) URLs.' },
  },
  required: ['title', 'body', 'source'],
}

export const inboxListSchema = {
  type: 'object' as const,
  properties: {},
}

export const inboxReadSchema = {
  type: 'object' as const,
  properties: {
    id: { type: 'string', description: 'Inbox id from inbox_list or inbox_append.' },
  },
  required: ['id'],
}

export async function runInboxAppend(args: unknown, opts: { vaultRoot: string; actor: string }): Promise<string> {
  const a = (args ?? {}) as { title?: unknown; body?: unknown; source?: unknown; tags?: unknown; links?: unknown }
  const result = await appendInbox(opts.vaultRoot, {
    title: a.title,
    body: a.body,
    source: a.source,
    tags: a.tags,
    links: a.links,
    actor: opts.actor,
  })
  if (!result.ok) return JSON.stringify(result)
  return JSON.stringify({
    ok: true,
    id: result.record.id,
    deduped: result.deduped,
    sha256: result.record.sha256,
    path: `inbox/${result.record.id}.md`,
  })
}

export async function runInboxList(opts: { vaultRoot: string }): Promise<string> {
  const items = await listInbox(opts.vaultRoot)
  return JSON.stringify({
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      source: item.source,
      token: item.token,
      tags: item.tags,
      created: item.created,
      bytes: item.bytes,
    })),
  })
}

export async function runInboxRead(args: unknown, opts: { vaultRoot: string }): Promise<string> {
  const id = args && typeof args === 'object' ? (args as { id?: unknown }).id : undefined
  const result = await readInbox(opts.vaultRoot, typeof id === 'string' ? id : '')
  if (!result.ok) return JSON.stringify(result)
  return JSON.stringify({ ok: true, record: result.record, body: result.body })
}
