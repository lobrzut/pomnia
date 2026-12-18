// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, CheckCircle2, ChevronDown, Info, Loader2, X, XCircle } from 'lucide-react'
import clsx from 'clsx'
import { primaryButtonClass } from '../lib/calmChrome'
import { isMini } from '../lib/flavour'
import { useStore } from '../store/useStore'

export function GlassCard({
  children,
  className,
  hover,
  delay = 0,
  onClick
}: {
  children: ReactNode
  className?: string
  hover?: boolean
  delay?: number
  onClick?: () => void
}) {
  return (
    <motion.div
      // No opacity here — nested under App route crossfade, opacity:0 can stick invisible in Electron.
      // Keep enter motion soft so it doesn't fight the page fade (y 6 / ~240ms).
      initial={{ y: 6 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={hover ? { y: -2 } : undefined}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      onClick={onClick}
      className={clsx(
        'glass rounded-[var(--radius-xl)]',
        hover && 'glass-hover cursor-pointer',
        onClick && 'no-drag cursor-pointer',
        className
      )}
    >
      {children}
    </motion.div>
  )
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled,
  className,
  type = 'button'
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger' | 'soft'
  disabled?: boolean
  className?: string
  type?: 'button' | 'submit'
}) {
  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.97 }}
      whileHover={disabled ? undefined : { scale: 1.02 }}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'no-drag relative inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
        isMini ? 'min-h-11 rounded-2xl px-5 text-[15px]' : 'rounded-xl px-4 py-2.5 text-sm',
        variant === 'primary' && primaryButtonClass(isMini),
        variant === 'soft' && 'bg-white/8 text-ink hover:bg-white/14 border border-white/10',
        variant === 'ghost' && 'text-ink-dim hover:text-ink hover:bg-white/6',
        variant === 'danger' && 'bg-rose/15 text-rose border border-rose/30 hover:bg-rose/25',
        className
      )}
    >
      {children}
    </motion.button>
  )
}

export function Badge({ children, color = '#9aa3bd' }: { children: ReactNode; color?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ color, background: `${color}1f`, border: `1px solid ${color}33` }}
    >
      {children}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('animate-spin', className)} />
}

export function Toggle({
  checked,
  onChange,
  disabled,
  'aria-label': ariaLabel
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  'aria-label'?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'no-drag relative shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40',
        isMini ? 'h-7 w-[3.25rem]' : 'h-6 w-11',
        checked
          ? 'bg-mint shadow-[inset_0_1px_2px_#0003,0_0_14px_-3px_#34d399b3]'
          : 'bg-white/10 shadow-[inset_0_1px_3px_#0006] ring-1 ring-inset ring-white/10'
      )}
    >
      <motion.span
        aria-hidden
        animate={{ x: checked ? (isMini ? 26 : 22) : 2 }}
        transition={{ type: 'spring', stiffness: 550, damping: 32 }}
        className={clsx(
          'absolute left-0 top-0.5 rounded-full bg-white shadow-[0_1px_3px_#0006]',
          isMini ? 'h-6 w-6' : 'h-5 w-5',
        )}
      />
    </button>
  )
}

export function ProgressBar({ value, indeterminate }: { value?: number; indeterminate?: boolean }) {
  if (indeterminate) {
    // Honest "working, no ETA" sweep — for phases where we can't compute a %.
    return (
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
        <motion.div
          className="h-full w-1/3 rounded-full accent-grad"
          animate={{ x: ['-110%', '320%'] }}
          transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
    )
  }
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
      <motion.div
        className="h-full accent-grad"
        animate={{ width: `${Math.min(100, Math.max(0, value ?? 0))}%` }}
        transition={{ ease: 'easeOut', duration: 0.3 }}
      />
    </div>
  )
}

/** A short disclosure. The control stays on the page; the note opens on request. */
export function Disclosure({
  label,
  hideLabel,
  children,
  className,
}: {
  label: string
  hideLabel: string
  children: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="no-drag inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-dim transition-colors hover:text-ink"
        aria-expanded={open}
      >
        <ChevronDown className={clsx('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
        {open ? hideLabel : label}
      </button>
      {open && <div className="mt-3 space-y-3">{children}</div>}
    </div>
  )
}

export function Field({
  label,
  children
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-faint">{label}</span>
      {children}
    </label>
  )
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'no-drag w-full border border-white/10 bg-black/30 text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-iris/60 focus:ring-2 focus:ring-iris/20',
        isMini ? 'min-h-12 rounded-2xl px-4 text-base' : 'rounded-xl px-3.5 py-2.5 text-sm',
        props.className
      )}
    />
  )
}

const TOAST_ICON = {
  info: <Info className="h-5 w-5 text-cyan" />,
  success: <CheckCircle2 className="h-5 w-5 text-mint" />,
  warn: <AlertTriangle className="h-5 w-5 text-amber" />,
  error: <XCircle className="h-5 w-5 text-rose" />
}

export function Toasts() {
  const { toasts, dismiss } = useStore()
  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-50 flex w-80 flex-col gap-3">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 40, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.9 }}
            transition={{ ease: [0.16, 1, 0.3, 1], duration: 0.4 }}
            className="glass pointer-events-auto flex items-start gap-3 rounded-2xl p-3.5"
          >
            {TOAST_ICON[t.kind]}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">{t.title}</div>
              {t.detail && <div className="mt-0.5 break-words text-xs text-ink-dim">{t.detail}</div>}
              {t.actionLabel && t.onAction && (
                <button
                  type="button"
                  className="no-drag mt-2 rounded-lg bg-mint/20 px-2.5 py-1 text-[11px] font-semibold text-mint hover:bg-mint/30"
                  onClick={() => {
                    const run = t.onAction
                    dismiss(t.id)
                    run?.()
                  }}
                >
                  {t.actionLabel}
                </button>
              )}
            </div>
            <button onClick={() => dismiss(t.id)} className="no-drag text-ink-faint hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function SourceTile({ glyph, color, size = 44 }: { glyph: string; color: string; size?: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-2xl font-bold"
      style={{
        width: size,
        height: size,
        color,
        background: `linear-gradient(150deg, ${color}33, ${color}0d)`,
        border: `1px solid ${color}40`,
        fontSize: size * 0.34
      }}
    >
      {glyph}
    </div>
  )
}
