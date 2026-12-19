// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Which document a Mini read is allowed to land in.
 *
 * The editor opens before the read returns. Open A, go back, open B, and A's
 * response can still be in flight. Applying it writes A's body into B's
 * editor and into the baseline B would save against. A generation is the
 * open that is current; a response whose generation is older is dropped,
 * including when it fails. Closing or switching bumps the generation so the
 * in-flight read cannot close or fill the document that replaced it.
 *
 * Editing stays closed until that read succeeds. A keystroke during the gap
 * would otherwise sit in the buffer and then be saved as the document, or be
 * thrown away when the late body arrives — either way it is not the user's
 * edit of the file they are looking at.
 */

export interface RemoteDoc<T> {
  item: T | null
  text: string
  /** The body the successful read returned. Dirty is text against this. */
  original: string
  /** True only after the read that opened `item` succeeded. */
  ready: boolean
  generation: number
}

export type RemoteRead = { content: string } | { error: string; detail: string }

export type OpenStatus =
  | { status: 'loaded' }
  | { status: 'failed'; error: string; detail: string }
  | { status: 'stale' }

export function closedDoc<T>(): RemoteDoc<T> {
  return { item: null, text: '', original: '', ready: false, generation: 0 }
}

export function beginOpen<T>(doc: RemoteDoc<T>, item: T): RemoteDoc<T> {
  return { item, text: '', original: '', ready: false, generation: doc.generation + 1 }
}

/** Drop the open document and invalidate any read still in flight. */
export function invalidate<T>(doc: RemoteDoc<T>): RemoteDoc<T> {
  return { item: null, text: '', original: '', ready: false, generation: doc.generation + 1 }
}

export function canSave<T>(doc: RemoteDoc<T>): boolean {
  return doc.item !== null && doc.ready
}

export function isLoading<T>(doc: RemoteDoc<T>): boolean {
  return doc.item !== null && !doc.ready
}

/** Ignore keystrokes until the active read has succeeded. */
export function editText<T>(doc: RemoteDoc<T>, text: string): RemoteDoc<T> {
  if (!canSave(doc) || text === doc.text) return doc
  return { ...doc, text }
}

export function settleRead<T>(
  doc: RemoteDoc<T>,
  token: number,
  result: { ok: true; content: string } | { ok: false },
): { kind: 'ignored' } | { kind: 'failed'; doc: RemoteDoc<T> } | { kind: 'loaded'; doc: RemoteDoc<T> } {
  // A newer open, a close, or a document that already went away.
  if (token !== doc.generation || doc.item === null) return { kind: 'ignored' }
  if (!result.ok) {
    return {
      kind: 'failed',
      doc: { item: null, text: '', original: '', ready: false, generation: doc.generation },
    }
  }
  return {
    kind: 'loaded',
    doc: { ...doc, text: result.content, original: result.content, ready: true },
  }
}

/**
 * Open `item`, then apply the read only if this open is still the current one.
 *
 * `commit` publishes the document the UI is showing. A stale read returns
 * without committing, so it cannot replace the body, the baseline, or the
 * open document — and it cannot close one that a later open already showed.
 */
export async function openRemote<T>(
  session: { current: RemoteDoc<T> },
  commit: (doc: RemoteDoc<T>) => void,
  item: T,
  read: (item: T) => Promise<RemoteRead>,
): Promise<OpenStatus> {
  const next = beginOpen(session.current, item)
  const token = next.generation
  commit(next)
  let result: RemoteRead
  try {
    result = await read(item)
  } catch (e) {
    result = { error: 'failed', detail: e instanceof Error ? e.message : String(e) }
  }
  const settled = settleRead(
    session.current,
    token,
    'error' in result ? { ok: false } : { ok: true, content: result.content },
  )
  if (settled.kind === 'ignored') return { status: 'stale' }
  commit(settled.doc)
  if (settled.kind === 'failed' && 'error' in result) {
    return { status: 'failed', error: result.error, detail: result.detail }
  }
  return { status: 'loaded' }
}
