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
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, RefreshCw, Search } from 'lucide-react'

import type { RemoteSkillRow, RemoteSkillsSummary } from '@core/brain/remoteSkills'

import { Button, GlassCard, Spinner } from '../components/ui'
import { AgentPickBar, ListRow, ListSection } from '../components/EntityList'
import { MarkdownEditor } from '../components/MarkdownEditor'
import { api } from '../lib/api'
import { skillForAgent } from '../lib/copyForAgent'
import { referenceForAgent, referenceForCategory, skillCallName } from '@core/brain/agentReference'
import { uiLabels } from '../lib/labels'
import { useStore } from '../store/useStore'

export default function MiniSkills() {
  const labels = uiLabels()
  const toast = useStore((s) => s.toast)
  const setRoute = useStore((s) => s.setRoute)

  const [summary, setSummary] = useState<RemoteSkillsSummary | null>(null)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<{ rows: RemoteSkillRow[]; total: number } | null>(null)
  const [open, setOpen] = useState<RemoteSkillRow | null>(null)
  const [text, setText] = useState('')
  const [original, setOriginal] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const loadSummary = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.skillsRemoteList()
      if ('error' in r) {
        setError({ code: r.error, detail: r.detail })
        setSummary(null)
      } else {
        setError(null)
        setSummary(r)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSummary()
  }, [loadSummary])

  // Narrowing is a server round-trip, so it waits for the typing to settle
  // rather than firing per keystroke against a thousand-entry catalogue.
  useEffect(() => {
    const q = query.trim()
    if (!category && q.length < 2) {
      setRows(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true)
        try {
          const r = await api.skillsRemoteListIn({
            category: category ?? undefined,
            query: q || undefined,
          })
          if (cancelled) return
          if ('error' in r) {
            setError({ code: r.error, detail: r.detail })
            setRows({ rows: [], total: 0 })
          } else {
            setError(null)
            setRows({ rows: r.rows, total: r.total })
          }
        } finally {
          if (!cancelled) setLoading(false)
        }
      })()
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [category, query])

  async function openSkill(s: RemoteSkillRow) {
    setOpen(s)
    setText('')
    setOriginal('')
    const r = await api.skillsRemoteRead(s.path)
    if ('error' in r) {
      toast({ kind: 'error', title: labels.skillsRemoteReason(r.error), detail: r.detail })
      setOpen(null)
      return
    }
    setText(r.content)
    setOriginal(r.content)
  }

  async function save() {
    if (!open) return
    setSaving(true)
    try {
      const r = await api.skillsRemoteWrite(open.path, text)
      if ('error' in r) {
        toast({ kind: 'error', title: labels.skillsRemoteReason(r.error), detail: r.detail })
        return
      }
      setOriginal(text)
      toast({
        kind: 'success',
        title: r.unchanged ? labels.skillsSavedUnchanged : labels.skillsSaved(open.name),
        detail: labels.skillsSavedDetail,
      })
    } finally {
      setSaving(false)
    }
  }

  async function remove(s: RemoteSkillRow) {
    const r = await api.skillsRemoteDelete(s.path)
    if ('error' in r) {
      toast({ kind: 'error', title: labels.skillsRemoteReason(r.error), detail: r.detail })
      return
    }
    toast({ kind: 'success', title: labels.skillDeleted(s.name) })
    if (open?.path === s.path) setOpen(null)
    // Either view can be showing this row, so both are refreshed.
    void loadSummary()
    if (category || query.trim().length >= 2) {
      const again = await api.skillsRemoteListIn({
        category: category ?? undefined,
        query: query.trim() || undefined,
      })
      if (!('error' in again)) setRows({ rows: again.rows, total: again.total })
    }
  }

  const dirty = open !== null && text !== original
  const pickedSkills = useStore((s) => s.agentPick.skills)
  const pickedCategories = useStore((s) => s.agentPick.categories)
  const togglePickSkill = useStore((s) => s.togglePickSkill)
  const togglePickCategory = useStore((s) => s.togglePickCategory)
  const narrowed = category !== null || query.trim().length >= 2

  /** Defined here rather than at module scope: it closes over openSkill and remove. */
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
        actions={[{ label: labels.rowEdit, onClick: () => void openSkill(skill) }]}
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
        <Button variant="soft" className="shrink-0" onClick={() => void loadSummary()} disabled={loading}>
          {loading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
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
            text={text}
            onChange={setText}
            onClose={() => setOpen(null)}
            onSave={() => void save()}
            saving={saving}
            dirty={dirty}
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
            rows === null ? (
              <GlassCard className="shrink-0 p-5">
                <Spinner className="h-4 w-4" />
              </GlassCard>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <ListSection
                  title={category ? labels.skillsCategorySection(category) : labels.skillsPacksHeading}
                  count={rows.total}
                  empty={labels.skillsNoMatch}
                >
                  {rows.rows.map((s) => (
                    <SkillRow key={s.path} skill={s} />
                  ))}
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
                  would mean removing every skill inside it. */}
              <ListSection title={labels.skillsPacksHeading} count={summary.cliCount}>
                {summary.categories.map((c) => {
                  const pointer = referenceForCategory(c.category)
                  return (
                    <ListRow
                      key={c.category}
                      title={c.category}
                      subtitle={labels.skillsCategoryCount(c.count)}
                      onOpen={() => setCategory(c.category)}
                      copyText={
                        pointer
                          ? async () => ({ text: pointer, detail: labels.copiedCategory })
                          : undefined
                      }
                      picked={pickedCategories.some((p) => p.name === c.category)}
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
