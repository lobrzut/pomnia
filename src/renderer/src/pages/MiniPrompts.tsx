// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * The prompt library on the server — read, edit, and add.
 *
 * The sibling of MiniSkills, and deliberately the same shape, because they are
 * the same job: markdown in the vault that an agent will read. What differs is
 * who acts on it. A skill is followed by the agent; a prompt is the user's own
 * request, written once. Both now reach an agent the same way: a row click
 * copies a `Pomnia MCP:` reference the agent resolves with get_skill or
 * get_prompt. This comment used to say a prompt reaches the user as `/name` in
 * their client — Claude Code answers that with "Unknown command".
 *
 * Unlike skills, this screen can create. A library that starts empty and has
 * no way to gain a first entry is a directory listing, not a library. Create
 * is its own door: an existing name is refused, and the empty template is
 * never written over a prompt that is already there. Editing goes through
 * the write door, which only updates.
 */

import { useCallback, useEffect, useState } from 'react'
import { MessageSquareQuote, Plus, RefreshCw } from 'lucide-react'

import type { RemotePrompt } from '@core/brain/remoteSkills'
import { isSafePromptName } from '@core/brain/remoteSkills'
import { referenceForAgent } from '@core/brain/agentReference'

import { Button, GlassCard, Spinner } from '../components/ui'
import { AgentPickBar, ListRow, ListSection } from '../components/EntityList'
import { MarkdownEditor } from '../components/MarkdownEditor'
import { api } from '../lib/api'
import { promptForAgent } from '../lib/copyForAgent'
import { uiLabels } from '../lib/labels'
import { promptCreateView } from '../lib/promptCreate'
import { useRemoteDocument } from '../lib/useRemoteDocument'
import { useStore } from '../store/useStore'

/** What a new prompt starts as: the frontmatter it needs and nothing it does not. */
const TEMPLATE = '---\ndescription: \n---\n'

export default function MiniPrompts() {
  const labels = uiLabels()
  const toast = useStore((s) => s.toast)
  const setRoute = useStore((s) => s.setRoute)
  const pickedPrompts = useStore((s) => s.agentPick.prompts)
  const togglePickPrompt = useStore((s) => s.togglePickPrompt)

  const [prompts, setPrompts] = useState<RemotePrompt[] | null>(null)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const [newName, setNewName] = useState('')
  const [conflictName, setConflictName] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.promptsRemoteList()
      if ('error' in r) {
        setError({ code: r.error, detail: r.detail })
        setPrompts([])
        // A failed refresh is not an empty library. Leave the pick alone.
      } else {
        setError(null)
        setPrompts(r.prompts)
        const store = useStore.getState()
        for (const p of r.prompts) store.updatePickedPromptArguments(p.name, p.arguments)
        store.reconcileAgentPick({
          prompts: r.prompts.map((p) => ({ name: p.name, arguments: p.arguments })),
        })
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const editor = useRemoteDocument<string>({
    read: async (name) => {
      const r = await api.promptsRemoteRead(name)
      if ('error' in r) return r
      return { content: r.content }
    },
    write: async (name, text) => {
      const r = await api.promptsRemoteWrite(name, text)
      if ('error' in r) return r
      return { unchanged: r.unchanged }
    },
    savedTitle: (name, unchanged) => (unchanged ? labels.skillsSavedUnchanged : labels.promptsSaved(name)),
    // load() reconciles the pick, so the saved signature replaces the stale one.
    onSaved: () => {
      void load()
    },
  })
  const open = editor.doc

  async function remove(name: string) {
    const r = await api.promptsRemoteDelete(name)
    if ('error' in r) {
      toast({ kind: 'error', title: labels.skillsRemoteReason(r.error), detail: r.detail })
      return
    }
    useStore.getState().dropPickedPrompt(name)
    toast({ kind: 'success', title: labels.promptDeleted(name) })
    // Close the editor if it was showing the file that just went away.
    // closeIf also drops a read that is still in flight for this name.
    editor.closeIf((current) => current === name)
    void load()
  }

  async function create() {
    const name = newName.trim()
    if (!isSafePromptName(name)) {
      toast({ kind: 'error', title: labels.promptsNameBad })
      return
    }
    setCreating(true)
    try {
      const r = await api.promptsRemoteCreate(name, TEMPLATE)
      const view = promptCreateView(name, r)
      if (view.kind === 'exists') {
        // The file was not touched. Offer the one that is already there
        // instead of announcing a create that did not happen.
        setConflictName(view.name)
        return
      }
      if (view.kind === 'error') {
        toast({ kind: 'error', title: labels.skillsRemoteReason(view.error), detail: view.detail })
        return
      }
      setConflictName(null)
      setNewName('')
      toast({ kind: 'success', title: labels.promptsCreated(name) })
      await load()
      // Straight into the editor: nobody creates a prompt in order to look at
      // its name in a list.
      await editor.open(name)
    } finally {
      setCreating(false)
    }
  }

  function openExisting() {
    if (!conflictName) return
    const name = conflictName
    setConflictName(null)
    void editor.open(name)
  }

  return (
    <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-3xl flex-1 flex-col overflow-hidden">
      <div className="mb-5 flex shrink-0 flex-wrap items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl accent-grad ring-glow">
          <MessageSquareQuote className="h-6 w-6 text-white" />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-[26px] font-bold tracking-tight text-grad">{labels.promptsTitle}</h1>
        </div>
        <Button variant="soft" className="shrink-0" onClick={() => void load()} disabled={loading}>
          {loading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {labels.promptsRefresh}
        </Button>
      </div>

      {error && (
        <GlassCard className="mb-4 shrink-0 p-5">
          <p className="text-xs text-amber">{labels.skillsRemoteReason(error.code)}</p>
          {(error.code === 'unauthorized' || error.code === 'no-token') && (
            <Button className="mt-3" variant="soft" onClick={() => setRoute('settings')}>
              {labels.navSettings}
            </Button>
          )}
        </GlassCard>
      )}

      {open ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <MarkdownEditor
            title={`/${open}`}
            subtitle={labels.promptsHowItReaches}
            text={editor.text}
            onChange={editor.setText}
            onClose={editor.close}
            onSave={() => void editor.save()}
            saving={editor.saving}
            dirty={editor.dirty}
            pending={editor.loading}
          />
        </div>
      ) : (
        <>
          <GlassCard className="mb-4 shrink-0 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value)
                  setConflictName(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void create()
                }}
                placeholder={labels.promptsNewName}
                spellCheck={false}
                className="no-drag min-h-12 min-w-0 flex-1 basis-48 rounded-2xl border border-white/10 bg-black/30 px-4 text-base text-ink placeholder:text-ink-faint"
              />
              <Button className="shrink-0" onClick={() => void create()} disabled={creating || newName.trim() === ''}>
                <Plus className="h-3.5 w-3.5" />
                {labels.promptsCreate}
              </Button>
            </div>
            {conflictName && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-xs text-amber">{labels.promptsAlreadyExists(conflictName)}</p>
                <Button variant="soft" className="shrink-0" onClick={openExisting}>
                  {labels.promptsOpenExisting}
                </Button>
              </div>
            )}
          </GlassCard>

          <AgentPickBar />

          {prompts === null ? (
            <GlassCard className="shrink-0 p-5">
              <Spinner className="h-4 w-4" />
            </GlassCard>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ListSection
                title={labels.promptsTitle}
                count={prompts.length}
                empty={labels.promptsEmpty}
              >
                {prompts.map((p) => (
                  <ListRow
                    key={p.name}
                    title={`/${p.name}`}
                    subtitle={p.description}
                    meta={[
                      p.arguments.length === 0
                        ? labels.promptsNoArgs
                        : `${labels.promptsArgsLabel} ${p.arguments
                            .map((a) => (a.required ? `${a.name}*` : a.name))
                            .join(', ')}`,
                    ]}
                    copyText={async () => ({
                      text: referenceForAgent({ skills: [], prompts: [p] }),
                      detail: labels.copiedReference,
                    })}
                    copyBody={async () => {
                      const r = await api.promptsRemoteRead(p.name)
                      if ('error' in r) throw new Error(r.detail || r.error)
                      return promptForAgent(r.content)
                    }}
                    picked={pickedPrompts.some((x) => x.name === p.name)}
                    onTogglePick={() => togglePickPrompt({ name: p.name, arguments: p.arguments })}
                    actions={[{ label: labels.rowEdit, onClick: () => void editor.open(p.name) }]}
                    onDelete={() => void remove(p.name)}
                    deleteLabel={labels.rowDelete}
                    confirmLabel={labels.rowDeleteConfirm}
                  />
                ))}
              </ListSection>
            </div>
          )}
        </>
      )}
    </div>
  )
}
