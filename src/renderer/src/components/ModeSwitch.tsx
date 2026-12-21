// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { useState } from 'react'
import { GlassCard } from './ui'
import { Hint } from './Hint'
import { api } from '../lib/api'
import { uiLabels } from '../lib/labels'
import { applyRuntimeFlavour, isMini, type Flavour } from '../lib/flavour'

export function ModeSwitch() {
  const labels = uiLabels()
  const [busy, setBusy] = useState(false)
  const current: Flavour = isMini ? 'mini' : 'full'

  async function choose(mode: Flavour) {
    if (busy || mode === current) return
    setBusy(true)
    try {
      applyRuntimeFlavour(mode)
      await api.appSetMode(mode, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard className="mb-4 p-5">
      <div className="mb-1 text-sm font-semibold text-ink" data-testid="mode-switch">
        {labels.modeSwitchTitle}
      </div>
      <p className="mb-3 text-xs text-ink-dim">{labels.modeSwitchLead}</p>
      <div className="flex gap-2">
        <ModeButton
          testId="mode-switch-full"
          active={current === 'full'}
          disabled={busy}
          label={labels.modeSwitchFull}
          onClick={() => void choose('full')}
        />
        <ModeButton
          testId="mode-switch-mini"
          active={current === 'mini'}
          disabled={busy}
          label={labels.modeSwitchMini}
          onClick={() => void choose('mini')}
        />
      </div>
      <div className="mt-3">
        <Hint text={labels.modeSwitchHint} />
      </div>
    </GlassCard>
  )
}

function ModeButton({
  testId,
  active,
  disabled,
  label,
  onClick,
}: {
  testId: string
  active: boolean
  disabled: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className={
        active
          ? 'flex-1 rounded-xl border border-mint/35 bg-mint/15 px-3 py-2 text-sm font-medium text-ink'
          : 'flex-1 rounded-xl border border-transparent px-3 py-2 text-sm font-medium text-ink-dim hover:bg-white/5 hover:text-ink'
      }
    >
      {label}
    </button>
  )
}
