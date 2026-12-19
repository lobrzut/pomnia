// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Mini's editor session: open a remote markdown file, then save it back.
 *
 * useEditableFile is the desktop twin and stays that way. Mini's answers are
 * `{ error, detail }` and a save can come back `unchanged`, and that hook's
 * own comment says a shared one would hide more than it saved. The race this
 * hook exists for — a late read for A landing in B — is Mini's, because Mini
 * shows the editor before the read returns. Both Mini pages use this so the
 * generation check cannot be fixed in one and left out of the other.
 */

import { useEffect, useRef, useState } from 'react'

import { uiLabels } from './labels'
import {
  canSave,
  closedDoc,
  editText,
  invalidate,
  isLoading,
  openRemote,
  type RemoteDoc,
  type RemoteRead,
} from './remoteDocument'
import { useStore } from '../store/useStore'

export interface RemoteDocument<T> {
  doc: T | null
  text: string
  original: string
  ready: boolean
  loading: boolean
  dirty: boolean
  saving: boolean
  open: (item: T) => Promise<void>
  close: () => void
  setText: (next: string) => void
  save: () => Promise<void>
  closeIf: (match: (item: T) => boolean) => void
}

export function useRemoteDocument<T>(opts: {
  read: (item: T) => Promise<RemoteRead>
  write: (item: T, text: string) => Promise<{ unchanged: boolean } | { error: string; detail: string }>
  savedTitle: (item: T, unchanged: boolean) => string
  onSaved?: (item: T) => void
}): RemoteDocument<T> {
  const toast = useStore((s) => s.toast)
  const session = useRef<RemoteDoc<T>>(closedDoc<T>())
  const [doc, setDoc] = useState(session.current)
  const [saving, setSaving] = useState(false)
  const optsRef = useRef(opts)
  optsRef.current = opts

  function commit(next: RemoteDoc<T>) {
    session.current = next
    setDoc(next)
  }

  // Unmount invalidates an in-flight read without rendering. A response that
  // arrives after the page is gone must not toast or write into a new mount.
  useEffect(() => {
    const held = session
    return () => {
      held.current = invalidate(held.current)
    }
  }, [])

  return {
    doc: doc.item,
    text: doc.text,
    original: doc.original,
    ready: doc.ready,
    loading: isLoading(doc),
    dirty: doc.ready && doc.text !== doc.original,
    saving,
    setText: (next) => commit(editText(session.current, next)),
    close: () => commit(invalidate(session.current)),
    closeIf: (match) => {
      const cur = session.current
      if (cur.item !== null && match(cur.item)) commit(invalidate(cur))
    },
    open: async (item) => {
      const outcome = await openRemote(session, commit, item, (it) => optsRef.current.read(it))
      if (outcome.status !== 'failed') return
      const labels = uiLabels()
      toast({
        kind: 'error',
        title: labels.skillsRemoteReason(outcome.error),
        detail: outcome.detail,
      })
    },
    save: async () => {
      const cur = session.current
      if (!canSave(cur) || cur.item === null) return
      const item = cur.item
      const text = cur.text
      const generation = cur.generation
      setSaving(true)
      try {
        const r = await optsRef.current.write(item, text)
        // Closed or switched while the save was in flight: do not move the
        // baseline of whatever is open now.
        if (session.current.generation !== generation || session.current.item !== item) return
        if ('error' in r) {
          const labels = uiLabels()
          toast({ kind: 'error', title: labels.skillsRemoteReason(r.error), detail: r.detail })
          return
        }
        commit({ ...session.current, original: text })
        const labels = uiLabels()
        toast({
          kind: 'success',
          title: optsRef.current.savedTitle(item, r.unchanged),
          detail: labels.skillsSavedDetail,
        })
        optsRef.current.onSaved?.(item)
      } finally {
        setSaving(false)
      }
    },
  }
}
