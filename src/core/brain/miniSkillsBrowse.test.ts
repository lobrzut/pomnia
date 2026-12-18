// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { runListSkills } from '../../../packages/brain-core/src/mcp/tools/skills.js'
import { referenceForCategory } from './agentReference.js'
import {
  appendSkillPage,
  categoryLabel,
  fulfillSkillsPage,
  initialSkillsView,
  refreshEnabled,
  refreshSkillsView,
  showMoreSkills,
  showResultsSpinner,
  syncSkillsFilter,
  type ListScope,
  type SkillListPage,
  type SkillsSource,
  type SkillsView,
} from './miniSkillsBrowse.js'
import { REMOTE_SKILLS_PAGE_LIMIT, rowsFromResponse, summaryFromResponse, type RemoteSkillRow } from './remoteSkills.js'

/**
 * Stage 3 of the 2026-12-18 skills audit.
 *
 * W3 — a category or a search past 200 rows is one page at a time, and the
 * pages together are the whole total.
 * S1 — the uncategorised count and the opened list are the same packages.
 * S2 — clearing a search retires the request it started.
 * S3 — Refresh reloads the open category, and a late reply does not.
 */

let root: string

function writeSkill(dir: string, category: string | null, name: string, description: string): void {
  const folder = category ? join(dir, 'cli', category, name) : join(dir, 'cli', name)
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    join(folder, 'SKILL.md'),
    `---\nname: ${name}\ndescription: ${description}\n---\n\n${name}\n`,
  )
}

function seedCount(dir: string, category: string, count: number, description: string): void {
  for (let i = 0; i < count; i++) {
    writeSkill(dir, category, `${category}-${String(i).padStart(4, '0')}`, description)
  }
}

function serverSource(dir: string, offsets: number[]): SkillsSource {
  return {
    async summary() {
      return summaryFromResponse(JSON.parse(runListSkills({}, { skillsRoot: dir })))
    },
    async page(opts) {
      offsets.push(opts.offset ?? 0)
      return rowsFromResponse(
        JSON.parse(
          runListSkills({ ...opts, limit: REMOTE_SKILLS_PAGE_LIMIT }, { skillsRoot: dir }),
        ),
      )
    },
  }
}

function names(view: SkillsView): string[] {
  return (view.rows?.rows ?? []).map((row) => row.name)
}

function assertComplete(view: SkillsView, total: number): void {
  const page = view.rows
  expect(page).not.toBeNull()
  expect(page!.total).toBe(total)
  expect(page!.nextOffset).toBeUndefined()
  const paths = page!.rows.map((row) => row.path)
  expect(paths).toHaveLength(total)
  expect(new Set(paths).size).toBe(total)
}

async function openFirst(scope: ListScope, offsets: number[]) {
  const source = serverSource(root, offsets)
  const session: { current: SkillsView } = { current: initialSkillsView() }
  const commit = (view: SkillsView) => {
    session.current = view
  }
  const decision = syncSkillsFilter(session, scope, commit)
  expect(decision.mode).toBe('load')
  if (decision.mode !== 'load') throw new Error('expected a narrowed list')
  await fulfillSkillsPage(session, source, scope, commit, decision.generation, 0, 'replace')
  return { session, source, commit, scope }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'pomnia-skills-pages-'))
  seedCount(root, 'cat-199', 199, 'plain')
  seedCount(root, 'cat-200', 200, 'plain')
  seedCount(root, 'cat-201', 201, 'plain')
  seedCount(root, 'cat-817', 817, 'zzbulk item')
})

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true })
})

describe('W3 paged categories and search', () => {
  it('keeps a repeated path out of the appended page', () => {
    const row = (name: string): RemoteSkillRow => ({
      path: `cli/${name}/SKILL.md`,
      kind: 'cli',
      name,
    })
    const merged = appendSkillPage(
      { rows: [row('a')], total: 2, nextOffset: 1 },
      { rows: [row('a'), row('b')], total: 2 },
    )
    expect(merged.rows.map((r) => r.path)).toEqual(['cli/a/SKILL.md', 'cli/b/SKILL.md'])
    expect(merged.total).toBe(2)
    expect(merged.nextOffset).toBeUndefined()
  })

  it.each([
    ['cat-199', 199],
    ['cat-200', 200],
  ])('fits %s in one page (%i)', async (category, total) => {
    const offsets: number[] = []
    const opened = await openFirst({ category, query: '' }, offsets)
    assertComplete(opened.session.current, total)
    expect(offsets).toEqual([0])
    expect(showMoreSkills(opened.session, opened.source, opened.scope, opened.commit)).toBeUndefined()
  })

  it('needs a second click for 201 and then the offset is gone', async () => {
    const offsets: number[] = []
    const opened = await openFirst({ category: 'cat-201', query: '' }, offsets)
    expect(opened.session.current.rows?.rows).toHaveLength(200)
    expect(opened.session.current.rows?.total).toBe(201)
    expect(opened.session.current.rows?.nextOffset).toBe(200)
    await showMoreSkills(opened.session, opened.source, opened.scope, opened.commit)
    assertComplete(opened.session.current, 201)
    expect(offsets).toEqual([0, 200])
  })

  it('appends 817 one page per click and does not fetch the rest on its own', async () => {
    const offsets: number[] = []
    const opened = await openFirst({ category: 'cat-817', query: '' }, offsets)
    expect(opened.session.current.rows?.rows).toHaveLength(REMOTE_SKILLS_PAGE_LIMIT)
    expect(opened.session.current.rows?.nextOffset).toBe(REMOTE_SKILLS_PAGE_LIMIT)
    await showMoreSkills(opened.session, opened.source, opened.scope, opened.commit)
    expect(opened.session.current.rows?.rows).toHaveLength(400)
    expect(opened.session.current.rows?.nextOffset).toBe(400)
    expect(offsets).toEqual([0, 200])
    let guard = 0
    while (opened.session.current.rows?.nextOffset !== undefined) {
      const more = showMoreSkills(opened.session, opened.source, opened.scope, opened.commit)
      expect(more).toBeDefined()
      await more
      expect(++guard).toBeLessThan(10)
    }
    assertComplete(opened.session.current, 817)
    expect(offsets).toEqual([0, 200, 400, 600, 800])
  })

  it('pages a search of more than 200 the same way', async () => {
    const offsets: number[] = []
    const opened = await openFirst({ category: null, query: 'zzbulk' }, offsets)
    expect(opened.session.current.rows?.total).toBe(817)
    expect(opened.session.current.rows?.nextOffset).toBe(200)
    let guard = 0
    while (opened.session.current.rows?.nextOffset !== undefined) {
      await showMoreSkills(opened.session, opened.source, opened.scope, opened.commit)
      expect(++guard).toBeLessThan(10)
    }
    assertComplete(opened.session.current, 817)
    expect(offsets).toEqual([0, 200, 400, 600, 800])
    expect(opened.session.current.rows?.rows.every((row) => row.category === 'cat-817')).toBe(true)
  })
})

describe('S1 uncategorised', () => {
  it('returns only the flat package when that section is opened', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-skills-uncat-'))
    try {
      writeSkill(dir, null, 'flat-pkg', 'sits in cli/')
      writeSkill(dir, 'cyber', 'filed-pkg', 'sits in a folder')
      const offsets: number[] = []
      const source = serverSource(dir, offsets)
      const summary = await source.summary()
      expect('error' in summary).toBe(false)
      if ('error' in summary) return
      const uncat = summary.categories.find((c) => c.category === '(uncategorised)')
      expect(uncat).toEqual({ category: '(uncategorised)', count: 1 })
      expect(summary.categories.find((c) => c.category === 'cyber')?.count).toBe(1)
      // The row shows the translated label. The sentinel still has no pointer,
      // which is what leaves off the checkbox and "Kopiuj kategorię".
      expect(categoryLabel(uncat!.category, 'bez kategorii')).toBe('bez kategorii')
      expect(categoryLabel(uncat!.category, 'uncategorised')).toBe('uncategorised')
      expect(categoryLabel('cyber', 'bez kategorii')).toBe('cyber')
      expect(referenceForCategory(uncat!.category)).toBe('')
      expect(referenceForCategory('cyber')).not.toBe('')

      const session: { current: SkillsView } = { current: initialSkillsView() }
      const commit = (view: SkillsView) => {
        session.current = view
      }
      const scope = { category: uncat!.category, query: '' }
      const decision = syncSkillsFilter(session, scope, commit)
      expect(decision.mode).toBe('load')
      if (decision.mode !== 'load') return
      await fulfillSkillsPage(session, source, scope, commit, decision.generation, 0, 'replace')
      expect(session.current.rows?.total).toBe(1)
      expect(session.current.rows?.rows.map((row) => row.path)).toEqual(['cli/flat-pkg/SKILL.md'])
      expect(session.current.rows?.rows.some((row) => row.name === 'filed-pkg')).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('S2 clearing a search', () => {
  it('ignores the reply that arrives after the box was cleared', async () => {
    const session: { current: SkillsView } = {
      current: {
        ...initialSkillsView(),
        summary: { own: [], categories: [], cliCount: 0 },
      },
    }
    const commit = (view: SkillsView) => {
      session.current = view
    }
    const late = deferred<SkillListPage>()
    const source: SkillsSource = {
      async summary() {
        return session.current.summary ?? { own: [], categories: [], cliCount: 0 }
      },
      page: () => late.promise,
    }
    const started = syncSkillsFilter(session, { category: null, query: 'nmap' }, commit)
    expect(started.mode).toBe('load')
    if (started.mode !== 'load') return
    const pending = fulfillSkillsPage(
      session,
      source,
      { category: null, query: 'nmap' },
      commit,
      started.generation,
      0,
      'replace',
    )
    expect(session.current.flight.resultsLoading).toBe(true)

    const cleared = syncSkillsFilter(session, { category: null, query: '' }, commit)
    expect(cleared).toEqual({ mode: 'clear' })
    expect(session.current.rows).toBeNull()
    expect(session.current.flight.resultsLoading).toBe(false)
    expect(session.current.flight.summaryLoading).toBe(false)
    expect(refreshEnabled(session.current)).toBe(true)
    expect(showResultsSpinner(session.current, { category: null, query: '' })).toBe(false)

    late.resolve({
      rows: [{ path: 'cli/late/SKILL.md', kind: 'cli', name: 'late' }],
      total: 1,
      nextOffset: 50,
    })
    await pending
    expect(session.current.rows).toBeNull()
    expect(session.current.flight.resultsLoading).toBe(false)
    expect(session.current.flight.summaryLoading).toBe(false)
    expect(refreshEnabled(session.current)).toBe(true)
    expect(showResultsSpinner(session.current, { category: null, query: '' })).toBe(false)
  })
})

describe('S3 refresh of the open category', () => {
  it('shows the names and count from after the change, and drops a late page', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-skills-refresh-'))
    try {
      writeSkill(dir, 'cyber', 'alpha', 'one')
      writeSkill(dir, 'cyber', 'beta', 'two')
      const live = serverSource(dir, [])
      const session: { current: SkillsView } = { current: initialSkillsView() }
      const commit = (view: SkillsView) => {
        session.current = view
      }
      const scope: ListScope = { category: 'cyber', query: '' }
      const opened = syncSkillsFilter(session, scope, commit)
      expect(opened.mode).toBe('load')
      if (opened.mode !== 'load') return
      await fulfillSkillsPage(session, live, scope, commit, opened.generation, 0, 'replace')
      expect(names(session.current)).toEqual(['alpha', 'beta'])
      expect(session.current.rows?.total).toBe(2)

      rmSync(join(dir, 'cli', 'cyber', 'alpha'), { recursive: true, force: true })
      writeSkill(dir, 'cyber', 'gamma', 'three')
      await refreshSkillsView(session, live, scope, commit)
      expect(names(session.current)).toEqual(['beta', 'gamma'])
      expect(session.current.rows?.total).toBe(2)
      expect(session.current.summary?.cliCount).toBe(2)
      expect(refreshEnabled(session.current)).toBe(true)

      const latePage = deferred<SkillListPage>()
      let pageStarted!: () => void
      const pageStartedP = new Promise<void>((resolve) => {
        pageStarted = resolve
      })
      const pending = refreshSkillsView(
        session,
        {
          async summary() {
            return { own: [], categories: [{ category: 'cyber', count: 99 }], cliCount: 99 }
          },
          page() {
            pageStarted()
            return latePage.promise
          },
        },
        scope,
        commit,
      )
      await pageStartedP
      expect(refreshEnabled(session.current)).toBe(false)
      expect(session.current.summary?.cliCount).toBe(99)

      await refreshSkillsView(session, live, scope, commit)
      expect(names(session.current)).toEqual(['beta', 'gamma'])
      expect(session.current.rows?.total).toBe(2)
      expect(session.current.summary?.cliCount).toBe(2)
      expect(refreshEnabled(session.current)).toBe(true)

      latePage.resolve({
        rows: [
          { path: 'cli/cyber/alpha/SKILL.md', kind: 'cli', name: 'alpha', category: 'cyber' },
          { path: 'cli/cyber/beta/SKILL.md', kind: 'cli', name: 'beta', category: 'cyber' },
        ],
        total: 2,
      })
      await pending
      expect(names(session.current)).toEqual(['beta', 'gamma'])
      expect(session.current.rows?.total).toBe(2)
      expect(session.current.summary?.cliCount).toBe(2)
      expect(refreshEnabled(session.current)).toBe(true)
      expect(session.current.flight.summaryLoading).toBe(false)
      expect(session.current.flight.resultsLoading).toBe(false)
      expect(showResultsSpinner(session.current, scope)).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
