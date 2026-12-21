// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { useState } from 'react'
import { HardDrive, MonitorSmartphone } from 'lucide-react'
import clsx from 'clsx'
import { AppLogo } from '../components/AppLogo'
import { Button } from '../components/ui'
import { uiLabels } from '../lib/labels'
import type { Flavour } from '../lib/flavour'

export default function ModePicker({
  onChoose,
}: {
  onChoose: (mode: Flavour) => Promise<void> | void
}) {
  const labels = uiLabels()
  const [picked, setPicked] = useState<Flavour | null>(null)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    if (!picked || busy) return
    setBusy(true)
    try {
      await onChoose(picked)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060a08] px-6"
      data-testid="mode-picker"
    >
      <div className="w-full max-w-xl">
        <div className="mb-8 flex flex-col items-center text-center">
          <AppLogo size="lg" />
          <h1 className="mt-5 text-[28px] font-semibold tracking-tight text-ink">{labels.modePickerTitle}</h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-dim">{labels.modePickerLead}</p>
        </div>
        <div className="grid gap-3">
          <ModeCard
            testId="mode-picker-full"
            selected={picked === 'full'}
            icon={HardDrive}
            title={labels.modePickerFullTitle}
            body={labels.modePickerFullBody}
            onClick={() => setPicked('full')}
          />
          <ModeCard
            testId="mode-picker-mini"
            selected={picked === 'mini'}
            icon={MonitorSmartphone}
            title={labels.modePickerMiniTitle}
            body={labels.modePickerMiniBody}
            onClick={() => setPicked('mini')}
          />
        </div>
        <div className="mt-6 flex justify-center">
          <Button onClick={() => void confirm()} disabled={!picked || busy}>
            {labels.modePickerContinue}
          </Button>
        </div>
      </div>
    </div>
  )
}

function ModeCard({
  testId,
  selected,
  icon: Icon,
  title,
  body,
  onClick,
}: {
  testId: string
  selected: boolean
  icon: typeof HardDrive
  title: string
  body: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={clsx(
        'no-drag flex w-full items-start gap-4 rounded-2xl border px-5 py-4 text-left transition-colors',
        selected
          ? 'border-mint/40 bg-mint/10'
          : 'border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]',
      )}
    >
      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/6 text-mint">
        <Icon className="h-5 w-5" />
      </span>
      <span>
        <span className="block text-[15px] font-semibold text-ink">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-dim">{body}</span>
      </span>
    </button>
  )
}
