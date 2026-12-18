import { describe, expect, it } from 'vitest'

import {
  canSave,
  closedDoc,
  editText,
  invalidate,
  openRemote,
  type RemoteDoc,
  type RemoteRead,
} from './remoteDocument'

/**
 * The read race in Mini Skills and Mini Prompts.
 *
 * Both pages open the editor, then apply whatever the read returns. The
 * sequence that used to substitute bodies is: open A, go back, open B, B's
 * read resolves, then A's read resolves or rejects. B must still be the open
 * document, with B's body and B's baseline.
 */

function gate<T>() {
  const session: { current: RemoteDoc<T> } = { current: closedDoc<T>() }
  const commit = (doc: RemoteDoc<T>) => {
    session.current = doc
  }
  return {
    get doc() {
      return session.current
    },
    open(item: T, read: (item: T) => Promise<RemoteRead>) {
      return openRemote(session, commit, item, read)
    },
    back() {
      commit(invalidate(session.current))
    },
    type(text: string) {
      const next = editText(session.current, text)
      const changed = next !== session.current
      session.current = next
      return changed
    },
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function runLateRead<T>(label: string, a: T, b: T, bodyA: string, bodyB: string) {
  describe(label, () => {
    it('keeps B when A resolves after B', async () => {
      const g = gate<T>()
      const readA = deferred<RemoteRead>()
      const readB = deferred<RemoteRead>()
      const openedA = g.open(a, () => readA.promise)
      g.back()
      const openedB = g.open(b, () => readB.promise)

      expect(canSave(g.doc)).toBe(false)
      expect(g.type('typed while loading')).toBe(false)
      expect(g.doc.text).toBe('')

      readB.resolve({ content: bodyB })
      expect(await openedB).toEqual({ status: 'loaded' })
      expect(g.doc.item).toBe(b)
      expect(g.doc.text).toBe(bodyB)
      expect(g.doc.original).toBe(bodyB)
      expect(canSave(g.doc)).toBe(true)
      expect(g.type(`${bodyB} plus an edit`)).toBe(true)

      readA.resolve({ content: bodyA })
      expect(await openedA).toEqual({ status: 'stale' })
      expect(g.doc.item).toBe(b)
      expect(g.doc.text).toBe(`${bodyB} plus an edit`)
      expect(g.doc.original).toBe(bodyB)
      expect(g.doc.ready).toBe(true)
    })

    it('keeps B open when A rejects after B has loaded', async () => {
      const g = gate<T>()
      const readA = deferred<RemoteRead>()
      const readB = deferred<RemoteRead>()
      const openedA = g.open(a, () => readA.promise)
      g.back()
      const openedB = g.open(b, () => readB.promise)

      readB.resolve({ content: bodyB })
      await openedB
      readA.reject(new Error('late failure for A'))
      expect(await openedA).toEqual({ status: 'stale' })

      expect(g.doc.item).toBe(b)
      expect(g.doc.text).toBe(bodyB)
      expect(g.doc.original).toBe(bodyB)
      expect(g.doc.ready).toBe(true)
    })

    it('keeps B open when A returns an error after B has loaded', async () => {
      const g = gate<T>()
      const readA = deferred<RemoteRead>()
      const readB = deferred<RemoteRead>()
      const openedA = g.open(a, () => readA.promise)
      g.back()
      const openedB = g.open(b, () => readB.promise)

      readB.resolve({ content: bodyB })
      await openedB
      readA.resolve({ error: 'not-found', detail: 'gone' })
      expect(await openedA).toEqual({ status: 'stale' })

      expect(g.doc.item).toBe(b)
      expect(g.doc.text).toBe(bodyB)
      expect(g.doc.original).toBe(bodyB)
      expect(g.doc.ready).toBe(true)
    })
  })
}

runLateRead(
  'Mini Prompts',
  'prompt-a',
  'prompt-b',
  '---\ndescription: A\n---\nbody A\n',
  '---\ndescription: B\n---\nbody B\n',
)

runLateRead(
  'Mini Skills',
  { path: 'brain/a.md', name: 'skill-a' },
  { path: 'brain/b.md', name: 'skill-b' },
  '# skill A\n',
  '# skill B\n',
)

describe('closing invalidates the read that was in flight', () => {
  it('does not fill the editor when the response arrives after back', async () => {
    const g = gate<string>()
    const read = deferred<RemoteRead>()
    const opened = g.open('prompt-a', () => read.promise)
    g.back()
    read.resolve({ content: 'body A\n' })
    expect(await opened).toEqual({ status: 'stale' })
    expect(g.doc.item).toBeNull()
    expect(g.doc.text).toBe('')
    expect(g.doc.original).toBe('')
    expect(canSave(g.doc)).toBe(false)
  })

  it('does not reopen the editor when that read rejects after back', async () => {
    const g = gate<string>()
    const read = deferred<RemoteRead>()
    const opened = g.open('prompt-a', () => read.promise)
    g.back()
    read.reject(new Error('late failure'))
    expect(await opened).toEqual({ status: 'stale' })
    expect(g.doc.item).toBeNull()
    expect(g.doc.text).toBe('')
    expect(canSave(g.doc)).toBe(false)
  })
})

describe('a read that is still the current document', () => {
  it('closes the editor when that read fails', async () => {
    const g = gate<string>()
    const opened = g.open('only', async () => ({ error: 'not-found', detail: 'missing' }))
    expect(await opened).toEqual({ status: 'failed', error: 'not-found', detail: 'missing' })
    expect(g.doc.item).toBeNull()
    expect(canSave(g.doc)).toBe(false)
  })

  it('loads the body and the baseline together', async () => {
    const g = gate<string>()
    const opened = g.open('only', async () => ({ content: 'body\n' }))
    expect(await opened).toEqual({ status: 'loaded' })
    expect(g.doc.item).toBe('only')
    expect(g.doc.text).toBe('body\n')
    expect(g.doc.original).toBe('body\n')
    expect(canSave(g.doc)).toBe(true)
  })
})
