// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * One list, for everything that is a directory of markdown the user owns.
 *
 * Skills and prompts are the same object in different folders: a name, a
 * sentence saying what it is for, a size and a date, and a couple of things
 * you can do to it. The full app's Skills page settled what that should look
 * like; this is that layout, extracted, so Mini's two screens and the desktop
 * prompt library cannot each drift into their own version of it.
 *
 * Deletion is deliberately two clicks rather than a dialog. A dialog for a
 * file you can see, whose name you just read, is ceremony — but a single click
 * that removes something with no undo is a trap. The row arms, says so, and
 * disarms itself after a few seconds if you walk away.
 *
 * The row's text is a button. On a skill or prompt it copies a `Pomnia MCP:`
 * reference, which an agent with Pomnia connected resolves with its own tools;
 * "Copy text" hands over the text itself, for an agent without Pomnia. A
 * category row is the exception: that button opens the category, and
 * "Kopiuj kategorię" copies a pointer to that folder in Pomnia. The checkbox
 * and the action buttons are siblings of that text button — a box nested in
 * it would toggle and activate on the same key. The paragraph that stood here
 * said a click copies the name, and kept saying it for a release after the
 * click stopped doing that — so if the click changes again, this changes in
 * the same commit.
 *
 * Actions sit in one wrapping row, not a column. A column made every card as
 * tall as Edytuj + Kopiuj treść + Usuń, and on a narrow Mini window that
 * column was `shrink-0`, so the right edge (the only delete, and the header
 * buttons beside it) slid past the window and was clipped. One cluster, one
 * delete. Labels stay visible; the cluster wraps onto another line instead of
 * stretching the card or leaving the panel.
 */

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Trash2, X } from 'lucide-react'
import clsx from 'clsx'

import { referenceForAgent } from '@core/brain/agentReference'

import { isMini } from '../lib/flavour'
import { Button, GlassCard } from './ui'
import { uiLabels } from '../lib/labels'
import { useStore } from '../store/useStore'

/** How long an armed delete stays armed before it forgets. */
const ARM_TIMEOUT_MS = 4000

/** How long the row says it copied before going quiet again. */
const COPIED_MS = 1600

/** What a copy hands back when the toast should say more than a length. */
export interface CopyResult {
  text: string
  detail: string
}

/**
 * Something to put on the clipboard. A function is resolved at click time:
 * when it reads a body from disk or the server, reading every row's body just
 * to render the list would make the page pay for text nobody asked for.
 */
export type CopySource = string | (() => Promise<string | CopyResult>)

/**
 * Put something on the clipboard and say so — or say why not.
 *
 * A rejected clipboard write must not look like a successful one: the reader
 * would go and paste something stale into a chat window. A failed read is the
 * same lie one step earlier, so it is caught in the same try.
 */
function useCopy(): (source: CopySource) => Promise<boolean> {
  const labels = uiLabels()
  const toast = useStore((s) => s.toast)
  return async (source) => {
    let text: string
    let detail: string
    try {
      const got = typeof source === 'string' ? source : await source()
      text = typeof got === 'string' ? got : got.text
      if (!text) throw new Error(labels.copyEmpty)
      // A whole skill in a toast is a wall of text over the list it came from.
      detail = typeof got === 'string' ? labels.copiedChars(text.length) : got.detail
      await navigator.clipboard.writeText(text)
    } catch (e) {
      toast({ kind: 'error', title: labels.copyFailed, detail: (e as Error).message })
      return false
    }
    toast({ kind: 'success', title: labels.copied, detail })
    return true
  }
}

export function ListSection({
  title,
  count,
  empty,
  children,
}: {
  title: string
  count?: number
  /** Shown instead of children when there is nothing in the section. */
  empty?: string
  children?: React.ReactNode
}) {
  const isEmpty = empty !== undefined && (count === 0 || children === undefined)
  return (
    <GlassCard className="overflow-hidden p-0">
      <div className={clsx(
        'border-b border-white/5 font-semibold uppercase tracking-wider text-ink-faint',
        isMini ? 'px-4 py-2.5 text-[11px]' : 'px-3 py-2 text-[10px]',
      )}>
        {title}
        {count !== undefined && ` · ${count}`}
      </div>
      {isEmpty ? <p className="px-3 py-4 text-xs text-ink-dim">{empty}</p> : children}
    </GlassCard>
  )
}

export interface RowAction {
  label: string
  icon?: React.ComponentType<{ className?: string }>
  onClick: () => void
}

export function ListRow({
  title,
  subtitle,
  meta,
  actions,
  onOpen,
  copyText,
  copyBody,
  picked,
  onTogglePick,
  pickLabel,
  pickUnavailable,
  onDelete,
  deleteLabel,
  confirmLabel,
}: {
  title: string
  subtitle?: string
  /** Short facts under the description — size, date, category. */
  meta?: (string | undefined)[]
  actions?: RowAction[]
  /** Makes the whole row activate; keep it the same as the primary action. */
  onOpen?: () => void
  /**
   * What a click on the row puts on the clipboard. Takes precedence over
   * `onOpen`, because the two would fight over the same click.
   */
  copyText?: CopySource
  /** The text itself, behind its own button — for an agent with no Pomnia to resolve a reference. */
  copyBody?: () => Promise<string>
  /** Whether this row is in the shared reference. */
  picked?: boolean
  /** Shows the pick box. Leave unset for rows that are not skills, prompts, or categories. */
  onTogglePick?: () => void
  /** Tooltip and accessible name for the pick box. Defaults to the skill wording. */
  pickLabel?: string
  /** Why this row cannot join a reference. Disables the box and says why on hover. */
  pickUnavailable?: string
  onDelete?: () => void
  deleteLabel?: string
  confirmLabel?: string
}) {
  const labels = uiLabels()
  const copy = useCopy()
  const [armed, setArmed] = useState(false)
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current)
    },
    [],
  )

  async function copyRow(): Promise<void> {
    if (!copyText || !(await copy(copyText))) return
    setCopied(true)
    if (copyTimer.current) clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setCopied(false), COPIED_MS)
  }

  useEffect(() => {
    if (!armed) return
    timer.current = setTimeout(() => setArmed(false), ARM_TIMEOUT_MS)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [armed])

  const facts = (meta ?? []).filter((m): m is string => Boolean(m))
  // A category row has both: the text button opens the folder, the other
  // button copies the pointer. A skill row has only copyText, so the text
  // button copies. The checkbox stays a sibling so Space on it does not activate.
  const clickCopies = Boolean(copyText) && !onOpen
  const activate = clickCopies ? () => void copyRow() : onOpen
  const boxLabel = `${pickUnavailable ?? pickLabel ?? labels.pickAdd}: ${title}`
  const text = (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        <span className={clsx('truncate font-semibold text-ink', isMini ? 'text-[15px]' : 'text-sm')}>{title}</span>
        {clickCopies &&
          (copied ? (
            <Check className="h-3 w-3 shrink-0 text-mint" />
          ) : (
            // Only on hover: the mark is a reminder of what the click does,
            // not a decoration every row has to carry.
            <Copy className="h-3 w-3 shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" />
          ))}
      </div>
      <p className={clsx('mt-0.5 line-clamp-2 leading-snug text-ink-dim', isMini ? 'text-[13px]' : 'text-[11px]')}>{subtitle || '—'}</p>
      {facts.length > 0 && (
        <div className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-0 text-[10px] text-ink-faint">
          {facts.map((f) => (
            <span key={f} className="min-w-0 max-w-full break-all">
              {f}
            </span>
          ))}
        </div>
      )}
    </>
  )

  return (
    <div
      className={clsx(
        'group flex min-w-0 flex-wrap items-start border-b border-white/5 last:border-0',
        isMini ? 'gap-x-3 gap-y-2 px-4 py-3.5' : 'gap-x-3 gap-y-1.5 px-3 py-2.5',
        activate && 'hover:bg-white/[0.03]',
      )}
    >
      {onTogglePick && (
        // The wrapper carries the tooltip because a disabled input shows none,
        // and it swallows the click so ticking a box never also copies the row.
        <span
          className="no-drag mt-0.5 shrink-0"
          title={pickUnavailable ?? pickLabel ?? labels.pickAdd}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={Boolean(picked)}
            disabled={Boolean(pickUnavailable)}
            aria-label={boxLabel}
            onChange={() => onTogglePick()}
            className="h-3.5 w-3.5 cursor-pointer accent-iris disabled:cursor-not-allowed disabled:opacity-30"
          />
        </span>
      )}
      {activate ? (
        <button
          type="button"
          className="min-w-0 flex-1 cursor-pointer appearance-none border-0 bg-transparent p-0 text-left font-[inherit] text-inherit"
          aria-label={title}
          title={clickCopies ? labels.rowCopyReference : undefined}
          onClick={() => activate()}
        >
          {text}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{text}</div>
      )}
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5">
        {(actions ?? []).map((a) => (
          <button
            key={a.label}
            type="button"
            title={a.label}
            className={clsx(
              'no-drag inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg font-medium text-iris hover:bg-white/5 hover:text-cyan',
              isMini ? 'px-2.5 py-1.5 text-[13px]' : 'px-2 py-1 text-[11px]',
            )}
            onClick={(e) => {
              e.stopPropagation()
              a.onClick()
            }}
          >
            {a.icon && <a.icon className="h-3 w-3" />}
            {a.label}
          </button>
        ))}
        {copyText && onOpen && (
          <button
            type="button"
            title={labels.rowCopyCategoryHint}
            className={clsx(
              'no-drag inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg font-medium text-iris hover:bg-white/5 hover:text-cyan',
              isMini ? 'px-2.5 py-1.5 text-[13px]' : 'px-2 py-1 text-[11px]',
            )}
            onClick={(e) => {
              e.stopPropagation()
              void copy(copyText)
            }}
          >
            <Copy className="h-3 w-3" />
            {labels.rowCopyCategory}
          </button>
        )}
        {copyBody && (
          <button
            type="button"
            title={labels.rowCopyText}
            className={clsx(
              'no-drag inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg font-medium text-iris hover:bg-white/5 hover:text-cyan',
              isMini ? 'px-2.5 py-1.5 text-[13px]' : 'px-2 py-1 text-[11px]',
            )}
            onClick={(e) => {
              e.stopPropagation()
              void copy(copyBody)
            }}
          >
            <Copy className="h-3 w-3" />
            {labels.rowCopyText}
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            title={armed ? (confirmLabel ?? 'Confirm') : (deleteLabel ?? 'Delete')}
            className={clsx(
              'no-drag inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg font-medium',
              isMini ? 'px-2.5 py-1.5 text-[13px]' : 'px-2 py-1 text-[11px]',
              armed
                ? 'bg-rose/15 text-rose'
                : 'text-ink-faint hover:bg-white/5 hover:text-rose',
            )}
            onClick={(e) => {
              e.stopPropagation()
              // First click arms and says so; the second is the one that acts.
              if (!armed) {
                setArmed(true)
                return
              }
              setArmed(false)
              onDelete()
            }}
          >
            <Trash2 className="h-3 w-3" />
            {armed ? (confirmLabel ?? 'Confirm') : (deleteLabel ?? 'Delete')}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * The shared reference, while anything is picked.
 *
 * Rendered on all four list pages — Skills and Prompts, desktop and Mini —
 * because the pick is one list across them: mixing a skill with a prompt, or
 * a category with a skill, means starting on one page and finishing on the
 * other. Nothing picked renders nothing; a bar that is always there is a bar
 * people stop seeing.
 */
export function AgentPickBar() {
  const labels = uiLabels()
  const copy = useCopy()
  const pick = useStore((s) => s.agentPick)
  const clearPick = useStore((s) => s.clearPick)
  if (pick.skills.length + pick.prompts.length + pick.categories.length === 0) return null

  const reference = referenceForAgent({
    skills: pick.skills.map((s) => s.call),
    prompts: pick.prompts,
    categories: pick.categories.map((c) => c.name),
  })
  return (
    <GlassCard className="mb-3 flex w-full min-w-0 shrink-0 flex-wrap items-center gap-2 px-3 py-2">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-xs font-semibold text-ink">
          {labels.pickSummary(pick.skills.length, pick.prompts.length, pick.categories.length)}
        </p>
        <p className="truncate font-mono text-[10px] text-ink-faint">{reference.split('\n')[0]}</p>
      </div>
      <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
        <Button
          onClick={() => void copy(async () => ({ text: reference, detail: labels.copiedReference }))}
          className="shrink-0 !px-2.5 !py-1.5 !text-xs"
        >
          <Copy className="h-3.5 w-3.5" />
          {labels.pickCopy}
        </Button>
        <Button variant="soft" onClick={clearPick} className="shrink-0 !px-2.5 !py-1.5 !text-xs">
          <X className="h-3.5 w-3.5" />
          {labels.pickClear}
        </Button>
      </div>
    </GlassCard>
  )
}
