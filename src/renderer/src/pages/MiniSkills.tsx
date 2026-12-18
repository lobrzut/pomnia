// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * The skills on the server — see them, and change them.
 *
 * Three screens in one page, because there are 1259 skills and a flat list of
 * them is not a screen anybody can use: the categories, the skills inside one
 * category, and the editor. Search cuts across all of it.
 *
 * The first version asked `/sync/manifest` and drew whatever came back. That
 * is the replication endpoint — a sha256 of every file in the vault — so it
 * took 59.6 seconds, returned 2.8 MB, and reported 8044 entries where there
 * are 1259 skills, because backups belong in a replication manifest by design.
 * It now asks `/admin/skills`, which answers the question actually being asked.
 *
 * A category past 200 skills comes back with `nextOffset`. The next page is a
 * click, not a loop. Refresh, save, and delete all reload the summary and the
 * list that is actually open; a reply for a list the user has already left
 * is dropped.
 *
 * This page does not create a skill by name. A package is created through
 * its own door, which refuses a directory that already exists, and an edit
 * only writes a file that is already there — so there is no empty-template
 * overwrite of the kind the prompt library had.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, RefreshCw, Search } from 'lucide-react'

import type { RemoteSkillRow } from '@core/brain/remoteSkills'
import { categoryIsPicked, referenceForAgent, referenceForCategory, skillCallName } from '@core/brain/agentReference'
import {
  categoryLabel,
  fulfillSkillsPage,
  initialSkillsView,
  listScope,
  refreshEnabled,
  refreshSkillsView,
  showMoreSkills,
  showResultsSpinner,
  syncSkillsFilter,
  type SkillsSource,
  type SkillsView,
} from '@core/brain/miniSkillsBrowse'

import { Button, GlassCard, Spinner } from '../components/ui'
import { AgentPickBar, ListRow, ListSection } from '../components/EntityList'
import { MarkdownEditor } from '../components/MarkdownEditor'
import { api } from '../lib/api'
import { skillForAgent } from '../lib/copyForAgent'
import { uiLabels } from '../lib/labels'
import { useRemoteDocument } from '../lib/useRemoteDocument'
import { useStore } from '../store/useStore'

/**
 * `cli/<category>/<name>/SKILL.md` and nothing flatter or deeper.
 * A search page, or a page that still has `nextOffset`, is not this folder's whole list.
 */
function cliSkillInCategory(path: string, category: string): boolean {
  const prefix = `cli/${category}/`
  if (!path.startsWith(prefix)) return false
  return /^[^/]+\/SKILL\.md$/.test(path.slice(prefix.length))
}

/**
 * Reconcile the pick with a Mini skills refresh.
 *
 * The own list in the summary is complete. A category page is complete only
 * when it was not a search and the server sent no further page. Anything else
 * that is already picked stays: absence from a partial page is not a delete.
 */
function syncMiniPick(view: SkillsView, scope: { category: string | null; query: string }): void {
  if (!view.summary) return
  const known = new Map<string, RemoteSkillRow>()
  for (const row of view.summary.own) known.set(row.path, row)
  for (const row of view.rows?.rows ?? []) known.set(row.path, row)
  const pageComplete =
    !view.error &&
    Boolean(scope.category) &&
    scope.query.trim() === '' &&
    view.rows !== null &&
    view.rows.nextOffset === undefined
  const { agentPick, reconcileAgentPick } = useStore.getState()
  const skills = agentPick.skills.flatMap((picked) => {
    const row = known.get(picked.key)
    if (row) {
      const call = skillCallName(row)
      return call ? [{ key: picked.key, call }] : []
    }
    if (!picked.key.startsWith('cli/')) return []
    if (pageComplete && scope.category && cliSkillInCategory(picked.key, scope.category)) return []
    return [picked]
  })
  reconcileAgentPick({
    skills,
    categories: view.summary.categories.map((c) => c.category),
  })
}

export default function MiniSkills() {
  const labels = uiLabels()
  const toast = useStore((s) => s.toast)
  const setRoute = useStore((s) => s.setRoute)

  const session = useRef<SkillsView>(initialSkillsView())
  const [view, setView] = useState(session.current)
  const commit = useCallback((next: SkillsView) => {
    session.current = next
    setView(next)
  }, [])
  const source = useRef<SkillsSource>({
    summary: () => api.skillsRemoteList(),
    page: (opts) => api.skillsRemoteListIn(opts),
  })

  const [category, setCategory] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const categoryRef = useRef(category)
  const queryRef = useRef(query)
  categoryRef.current = category
  queryRef.current = query
  const scope = { category, query }

  const refreshActive = useCallback(() => {
    return refreshSkillsView(
      session,
      source.current,
      { category: categoryRef.current, query: queryRef.current },
      commit,
    ).then(() => {
      // Summary and the open page are what this refresh actually loaded.
      // A cli skill on another page is not "deleted" just because it is not
      // in this reply — only the own list, and a category page that came back
      // complete, are enough to drop one.
      syncMiniPick(session.current, { category: categoryRef.current, query: queryRef.current })
    })
  }, [commit])

  const editor = useRemoteDocument<RemoteSkillRow>({
    read: async (skill) => {
      const r = await api.skillsRemoteRead(skill.path)
      if ('error' in r) return r
      return { content: r.content }
    },
    write: async (skill, text) => {
      const r = await api.skillsRemoteWrite(skill.path, text)
      if ('error' in r) return r
      return { unchanged: r.unchanged }
    },
    savedTitle: (skill, unchanged) =>
      unchanged ? labels.skillsSavedUnchanged : labels.skillsSaved(skill.name),
    onSaved: () => {
      void refreshActive()
    },
  })
  const open = editor.doc

  useEffect(() => {
    void refreshActive()
  }, [refreshActive])

  // Narrowing is a server round-trip, so it waits for the typing to settle
  // rather than firing per keystroke against a thousand-entry catalogue.
  // Clearing the box retires that round-trip immediately: the reply is not
  // allowed to turn the spinner back on after the box is already empty.
  useEffect(() => {
    const decision = syncSkillsFilter(session, { category, query }, commit)
    if (decision.mode === 'clear') return
    const generation = decision.generation
    let cancelled = false
    const timer = setTimeout(() => {
      if (cancelled) return
      void fulfillSkillsPage(
        session,
        source.current,
        { category, query },
        commit,
        generation,
        0,
        'replace',
      )
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [category, query, commit])

  async function remove(s: RemoteSkillRow) {
    const r = await api.skillsRemoteDelete(s.path)
    if ('error' in r) {
      toast({ kind: 'error', title: labels.skillsRemoteReason(r.error), detail: r.detail })
      return
    }
    useStore.getState().dropPickedSkill(s.path)
    toast({ kind: 'success', title: labels.skillDeleted(s.name) })
    editor.closeIf((current) => current.path === s.path)
    await refreshActive()
  }

  const pickedSkills = useStore((s) => s.agentPick.skills)
  const pickedCategories = useStore((s) => s.agentPick.categories)
  const togglePickSkill = useStore((s) => s.togglePickSkill)
  const togglePickCategory = useStore((s) => s.togglePickCategory)
  const narrowed = listScope(scope) !== null
  const rows = view.rows
  const summary = view.summary
  const error = view.error
  const refreshBusy = !refreshEnabled(view)

  /** Defined here rather than at module scope: it closes over editor.open and remove. */
  const SkillRow = ({ skill }: { skill: RemoteSkillRow }) => {
    const call = skillCallName(skill)
    const readBody = async (): Promise<string> => {
      const r = await api.skillsRemoteRead(skill.path)
      if ('error' in r) throw new Error(r.detail || r.error)
      return skillForAgent(r.content, labels.skillLeftBehindFiles)
    }
    return (
      <ListRow
        title={skill.name}
        subtitle={skill.description}
        meta={skill.category ? [skill.category] : undefined}
        copyText={async () =>
          call
            ? { text: referenceForAgent({ skills: [call], prompts: [] }), detail: labels.copiedReference }
            : { text: await readBody(), detail: labels.copiedTextInstead }
        }
        copyBody={readBody}
        picked={pickedSkills.some((p) => p.key === skill.path)}
        onTogglePick={() => {
          if (call) togglePickSkill({ key: skill.path, call })
        }}
        pickUnavailable={call ? undefined : labels.pickUnavailable}
        actions={[{ label: labels.rowEdit, onClick: () => void editor.open(skill) }]}
        onDelete={() => void remove(skill)}
        deleteLabel={labels.rowDelete}
        confirmLabel={labels.rowDeleteConfirm}
      />
    )
  }

  return (
    <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-3xl flex-1 flex-col overflow-hidden">
      <div className="mb-5 flex shrink-0 flex-wrap items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl accent-grad ring-glow">
          <BookOpen className="h-6 w-6 text-white" />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-[26px] font-bold tracking-tight text-grad">{labels.skillsTitle}</h1>
        </div>
        <Button variant="soft" className="shrink-0" onClick={() => void refreshActive()} disabled={refreshBusy}>
          {refreshBusy ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {labels.skillsRefresh}
        </Button>
      </div>

      {error && (
        <GlassCard className="mb-4 shrink-0 p-5">
          <p className="text-xs text-amber">{labels.skillsRemoteReason(error.code)}</p>
          {/* A rejected token is fixed in one place, so the page says where. */}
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
            title={open.name}
            subtitle={open.description || undefined}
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
          <AgentPickBar />

          {/* Making a skill from a book moved to "Do Pomnia": it is an import,
              and this page is the list of what already exists. */}
          <div className="mb-4 flex shrink-0 flex-wrap items-center gap-2">
            {category && (
              <Button variant="soft" onClick={() => setCategory(null)}>
                <ChevronLeft className="h-3.5 w-3.5" />
                {labels.skillsBackToCategories}
              </Button>
            )}
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={labels.skillsSearchPlaceholder}
                spellCheck={false}
                className="no-drag min-h-12 w-full min-w-0 rounded-2xl border border-white/10 bg-black/30 py-2 pl-10 pr-4 text-base text-ink placeholder:text-ink-faint"
              />
            </div>
          </div>

          {narrowed ? (
            showResultsSpinner(view, scope) ? (
              <GlassCard className="shrink-0 p-5">
                <Spinner className="h-4 w-4" />
              </GlassCard>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <ListSection
                  title={
                    category
                      ? labels.skillsCategorySection(categoryLabel(category, labels.skillsUncategorised))
                      : labels.skillsPacksHeading
                  }
                  count={rows?.total}
                  empty={labels.skillsNoMatch}
                >
                  {rows?.rows.map((s) => (
                    <SkillRow key={s.path} skill={s} />
                  ))}
                  {rows && rows.nextOffset !== undefined && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 px-4 py-3">
                      <p className="text-[12px] text-ink-dim">
                        {labels.skillsShowing(rows.rows.length, rows.total)}
                      </p>
                      <Button
                        variant="soft"
                        disabled={view.flight.resultsLoading}
                        onClick={() => void showMoreSkills(session, source.current, scope, commit)}
                      >
                        {view.flight.resultsLoading ? <Spinner className="h-3.5 w-3.5" /> : null}
                        {labels.skillsShowMore}
                      </Button>
                    </div>
                  )}
                </ListSection>
              </div>
            )
          ) : summary === null ? (
            <GlassCard className="shrink-0 p-5">
              <Spinner className="h-4 w-4" />
            </GlassCard>
          ) : (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
              <ListSection
                title={labels.skillsOwnHeading}
                count={summary.own.length}
                empty={labels.skillsEmpty}
              >
                {summary.own.map((s) => (
                  <SkillRow key={s.path} skill={s} />
                ))}
              </ListSection>

              {/* Categories are navigation, not files: the row opens the
                  folder. Copy hands the agent a pointer to that folder in
                  Pomnia. There is nothing to delete — removing a category
                  would mean removing every skill inside it.
                  `(uncategorised)` is not a folder. referenceForCategory
                  returns nothing for it, and that is what hides the checkbox
                  and "Kopiuj kategorię". The title is translated; the value
                  opened is still the sentinel the summary counted. */}
              <ListSection title={labels.skillsPacksHeading} count={summary.cliCount}>
                {summary.categories.map((c) => {
                  const pointer = referenceForCategory(c.category)
                  return (
                    <ListRow
                      key={c.category}
                      title={categoryLabel(c.category, labels.skillsUncategorised)}
                      subtitle={labels.skillsCategoryCount(c.count)}
                      onOpen={() => setCategory(c.category)}
                      copyText={
                        pointer
                          ? async () => ({ text: pointer, detail: labels.copiedCategory })
                          : undefined
                      }
                      picked={categoryIsPicked(pickedCategories, c.category)}
                      onTogglePick={pointer ? () => togglePickCategory(c.category) : undefined}
                      pickLabel={labels.pickAddCategory}
                    />
                  )
                })}
              </ListSection>
            </div>
          )}
        </>
      )}
    </div>
  )
}
