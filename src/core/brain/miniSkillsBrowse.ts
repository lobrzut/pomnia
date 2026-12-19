// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * What Mini Skills is showing, and which reply is still allowed to change it.
 *
 * The server pages a category or a search at 200 rows and says where the next
 * page starts. The window keeps that offset and appends one page when asked.
 * It does not walk the catalogue ahead of the click: a category of 817 is a
 * button, not a loop.
 *
 * Summary loading and results loading are different flags. Clearing the
 * search box used to abandon the request without clearing the one flag both
 * of them shared, so Refresh stayed disabled after the box was already empty.
 * A reply is applied only when its generation is still the current one, which
 * is also what stops a slow Refresh from painting over a newer one.
 */

import { UNCATEGORISED_CATEGORY } from './agentReference.js'
import type { RemoteSkillRow, RemoteSkillsSummary } from './remoteSkills.js'

export interface SkillListPage {
  rows: RemoteSkillRow[]
  total: number
  nextOffset?: number
}

export interface SkillsFailure {
  error: string
  detail: string
}

export type SkillsPageResult = SkillListPage | SkillsFailure

export interface SkillsSource {
  summary(): Promise<RemoteSkillsSummary | SkillsFailure>
  page(opts: { category?: string; query?: string; offset?: number }): Promise<SkillsPageResult>
}

export interface ListScope {
  category: string | null
  query: string
}

/** What the server is being asked for. Null means the summary, not a page. */
export function listScope(scope: ListScope): { category?: string; query?: string } | null {
  const category = scope.category?.trim() ? scope.category.trim() : undefined
  const q = scope.query.trim()
  // A category is already a narrowing. The two-character floor is only for a
  // search that would otherwise match on the first letter of the catalogue.
  if (!category && q.length < 2) return null
  return { category, query: q ? q : undefined }
}

/**
 * The row title. The value Mini sends back to the server stays the sentinel
 * the summary counted; only the words on the row are translated.
 */
export function categoryLabel(category: string, uncategorisedLabel: string): string {
  return category.trim() === UNCATEGORISED_CATEGORY ? uncategorisedLabel : category
}

/** Append one page. A path already on screen is not listed twice. */
export function appendSkillPage(current: SkillListPage, next: SkillListPage): SkillListPage {
  const seen = new Set(current.rows.map((row) => row.path))
  const rows = current.rows.slice()
  for (const row of next.rows) {
    if (seen.has(row.path)) continue
    seen.add(row.path)
    rows.push(row)
  }
  return { rows, total: next.total, nextOffset: next.nextOffset }
}

interface BrowseFlight {
  summaryGen: number
  resultsGen: number
  summaryLoading: boolean
  resultsLoading: boolean
}

export interface SkillsView {
  summary: RemoteSkillsSummary | null
  error: { code: string; detail: string } | null
  rows: SkillListPage | null
  flight: BrowseFlight
}

export function initialSkillsView(): SkillsView {
  return {
    summary: null,
    error: null,
    rows: null,
    flight: { summaryGen: 0, resultsGen: 0, summaryLoading: false, resultsLoading: false },
  }
}

/** Refresh is busy only while the summary request it started is in flight. */
export function refreshEnabled(view: SkillsView): boolean {
  return !view.flight.summaryLoading
}

/** The big spinner stands in for a page that has not arrived yet. */
export function showResultsSpinner(view: SkillsView, scope: ListScope): boolean {
  return listScope(scope) !== null && view.rows === null
}

function isFailure(value: object): value is SkillsFailure {
  return 'error' in value && typeof (value as { error?: unknown }).error === 'string'
}

function failureOf(e: unknown): SkillsFailure {
  return { error: 'failed', detail: e instanceof Error ? e.message : String(e) }
}

async function settle<T>(run: () => Promise<T>): Promise<T | SkillsFailure> {
  try {
    return await run()
  } catch (e) {
    return failureOf(e)
  }
}

function applySummary(view: SkillsView, summary: RemoteSkillsSummary | SkillsFailure): SkillsView {
  if (isFailure(summary)) {
    return { ...view, error: { code: summary.error, detail: summary.detail }, summary: null }
  }
  return { ...view, error: null, summary }
}

function replacePage(view: SkillsView, page: SkillsPageResult): SkillsView {
  if (isFailure(page)) {
    return { ...view, error: { code: page.error, detail: page.detail }, rows: { rows: [], total: 0 } }
  }
  return {
    ...view,
    error: null,
    rows: { rows: page.rows, total: page.total, nextOffset: page.nextOffset },
  }
}

function finishSummary(view: SkillsView, gen: number): SkillsView {
  if (view.flight.summaryGen !== gen) return view
  return { ...view, flight: { ...view.flight, summaryLoading: false } }
}

function finishResults(view: SkillsView, gen: number): SkillsView {
  if (view.flight.resultsGen !== gen) return view
  return { ...view, flight: { ...view.flight, resultsLoading: false } }
}

/**
 * The search box was emptied, or it never held enough to be a search.
 * The request already in flight is retired here, before its reply arrives.
 */
export function clearSkillsResults(
  session: { current: SkillsView },
  commit: (view: SkillsView) => void,
): void {
  const flight = session.current.flight
  commit({
    ...session.current,
    rows: null,
    flight: { ...flight, resultsGen: flight.resultsGen + 1, resultsLoading: false },
  })
}

export type FilterDecision = { mode: 'clear' } | { mode: 'load'; generation: number }

/**
 * React to the box and the open category.
 *
 * Clearing retires the results request immediately. Starting a load does too,
 * so a page fetched for the previous query cannot land in this one. The
 * caller waits out the keystroke debounce and then fulfills `generation`.
 */
export function syncSkillsFilter(
  session: { current: SkillsView },
  scope: ListScope,
  commit: (view: SkillsView) => void,
): FilterDecision {
  if (!listScope(scope)) {
    clearSkillsResults(session, commit)
    return { mode: 'clear' }
  }
  const flight = session.current.flight
  const resultsGen = flight.resultsGen + 1
  commit({
    ...session.current,
    flight: { ...flight, resultsGen, resultsLoading: true },
  })
  return { mode: 'load', generation: resultsGen }
}

/**
 * Apply one page, if `generation` is still the request the view is waiting on.
 * `replace` is the first page of a category or a search. `append` is the next.
 */
export async function fulfillSkillsPage(
  session: { current: SkillsView },
  source: SkillsSource,
  scope: ListScope,
  commit: (view: SkillsView) => void,
  generation: number,
  offset: number,
  mode: 'replace' | 'append',
): Promise<void> {
  if (session.current.flight.resultsGen !== generation) return
  const narrowed = listScope(scope)
  if (!narrowed) return
  const page = await settle(() => source.page({ ...narrowed, offset }))
  if (session.current.flight.resultsGen !== generation) return
  if (isFailure(page)) {
    const failed =
      mode === 'append'
        ? { ...session.current, error: { code: page.error, detail: page.detail } }
        : replacePage(session.current, page)
    commit(finishResults(failed, generation))
    return
  }
  const rows =
    mode === 'append'
      ? appendSkillPage(session.current.rows ?? { rows: [], total: page.total }, page)
      : { rows: page.rows, total: page.total, nextOffset: page.nextOffset }
  commit(finishResults({ ...session.current, error: null, rows }, generation))
}

/** One click, one page. A click while a page is already loading does nothing. */
export function showMoreSkills(
  session: { current: SkillsView },
  source: SkillsSource,
  scope: ListScope,
  commit: (view: SkillsView) => void,
): Promise<void> | undefined {
  const have = session.current.rows
  if (!listScope(scope) || !have || have.nextOffset === undefined) return
  if (session.current.flight.resultsLoading) return
  const offset = have.nextOffset
  const flight = session.current.flight
  const generation = flight.resultsGen + 1
  commit({
    ...session.current,
    flight: { ...flight, resultsGen: generation, resultsLoading: true },
  })
  return fulfillSkillsPage(session, source, scope, commit, generation, offset, 'append')
}

/**
 * The one refresh: the summary, and the first page of whatever is open.
 *
 * Save, delete, and the Refresh button all come through here. A later refresh
 * or a cleared search bumps the generation, and this call then stops writing.
 */
export async function refreshSkillsView(
  session: { current: SkillsView },
  source: SkillsSource,
  scope: ListScope,
  commit: (view: SkillsView) => void,
): Promise<void> {
  let flight = session.current.flight
  const summaryGen = flight.summaryGen + 1
  flight = { ...flight, summaryGen, summaryLoading: true }
  const narrowed = listScope(scope)
  let resultsGen = flight.resultsGen
  if (narrowed) {
    resultsGen += 1
    flight = { ...flight, resultsGen, resultsLoading: true }
  }
  commit({ ...session.current, flight })

  const summaryCurrent = () => session.current.flight.summaryGen === summaryGen
  const resultsCurrent = () => session.current.flight.resultsGen === resultsGen

  try {
    const summary = await settle(() => source.summary())
    if (!summaryCurrent()) return
    commit(applySummary(session.current, summary))

    if (!narrowed) {
      commit(finishSummary(session.current, summaryGen))
      return
    }

    const page = await settle(() => source.page({ ...narrowed, offset: 0 }))
    if (!resultsCurrent()) {
      if (summaryCurrent()) commit(finishSummary(session.current, summaryGen))
      return
    }
    const replaced = replacePage(session.current, page)
    commit(finishResults(finishSummary(replaced, summaryGen), resultsGen))
  } catch (e) {
    if (!summaryCurrent()) return
    const failed = applySummary(session.current, failureOf(e))
    commit(
      resultsCurrent()
        ? finishResults(finishSummary(failed, summaryGen), resultsGen)
        : finishSummary(failed, summaryGen),
    )
  }
}
