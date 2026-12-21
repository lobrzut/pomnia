// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Runtime Mini vs Full — one installer, two modes.
 *
 * Compile-time flavour used to decide this for the life of the binary. The
 * unified app keeps that env var as a default for legacy Mini packs, then
 * lets `app-settings.json` own the choice after the first launch.
 */

export type AppMode = 'mini' | 'full'

export type AppModeSignals = {
  appMode?: unknown
  lastIndexedVaultRoot?: string
  vaultHealthFingerprint?: string
  onboarded?: boolean
  brainMcpUrl?: string
  replicaUrl?: string
  replicaToken?: string
  connectToken?: string
  brainTarget?: string
  /** True when a vault folder or brain-core data already exists on disk. */
  localVaultPresent?: boolean
  /** Compile-time flavour. Legacy Mini packs still pass `mini`. */
  compileFlavour?: AppMode
}

export type AppModeResolution = {
  mode: AppMode | null
  reason: 'stored' | 'local-vault' | 'remote-mini' | 'legacy-mini-build' | 'fresh'
}

export function normalizeAppMode(value: unknown): AppMode | undefined {
  return value === 'mini' || value === 'full' ? value : undefined
}

function filled(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

/** Existing full Desktop: a vault, an index, or a finished first-run wizard. */
export function hasLocalVaultConfigured(signals: AppModeSignals): boolean {
  if (signals.localVaultPresent) return true
  if (filled(signals.lastIndexedVaultRoot)) return true
  if (filled(signals.vaultHealthFingerprint)) return true
  if (signals.onboarded === true) return true
  return false
}

/**
 * Existing Mini: a remote server address or a replica/connect token, and no
 * local vault. Tokens are presence checks only — never logged.
 */
export function hasRemoteMiniSettings(signals: AppModeSignals): boolean {
  return (
    filled(signals.brainMcpUrl) ||
    filled(signals.replicaUrl) ||
    filled(signals.replicaToken) ||
    filled(signals.connectToken)
  )
}

/**
 * Decide Mini vs Full without asking, when the install already tells us.
 *
 * Order:
 * 1. A stored `appMode` wins.
 * 2. A local vault (or a finished Desktop wizard) → Full. Do not interrupt
 *    existing Desktop users with a picker.
 * 3. Remote-only Mini settings and no vault → Mini.
 * 4. A legacy Mini compile with nothing stored → Mini.
 * 5. Otherwise the install is fresh and the picker is required.
 */
export function resolveAppMode(signals: AppModeSignals): AppModeResolution {
  const stored = normalizeAppMode(signals.appMode)
  if (stored) return { mode: stored, reason: 'stored' }
  if (hasLocalVaultConfigured(signals)) return { mode: 'full', reason: 'local-vault' }
  if (hasRemoteMiniSettings(signals)) return { mode: 'mini', reason: 'remote-mini' }
  if (signals.compileFlavour === 'mini') return { mode: 'mini', reason: 'legacy-mini-build' }
  return { mode: null, reason: 'fresh' }
}

/** Embedded brain-core belongs to Full. Mini never starts it. */
export function shouldStartEmbeddedBrain(mode: AppMode | null | undefined): boolean {
  return mode === 'full'
}

export function isMiniMode(mode: AppMode | null | undefined, compileFlavour: AppMode = 'full'): boolean {
  if (mode === 'mini' || mode === 'full') return mode === 'mini'
  return compileFlavour === 'mini'
}
