// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { describe, expect, it } from 'vitest'

import {
  hasLocalVaultConfigured,
  hasRemoteMiniSettings,
  isMiniMode,
  resolveAppMode,
  shouldStartEmbeddedBrain,
} from './appMode.js'

describe('appMode migration', () => {
  it('keeps a stored mode and does not re-detect', () => {
    expect(resolveAppMode({ appMode: 'mini', onboarded: true, lastIndexedVaultRoot: '/vault' })).toEqual({
      mode: 'mini',
      reason: 'stored',
    })
    expect(resolveAppMode({ appMode: 'full', replicaToken: 'present' })).toEqual({
      mode: 'full',
      reason: 'stored',
    })
  })

  it('defaults an existing full Desktop install to full without a picker', () => {
    expect(resolveAppMode({ lastIndexedVaultRoot: '/home/me/Vault' })).toEqual({
      mode: 'full',
      reason: 'local-vault',
    })
    expect(resolveAppMode({ onboarded: true })).toEqual({ mode: 'full', reason: 'local-vault' })
    expect(resolveAppMode({ vaultHealthFingerprint: 'abc' })).toEqual({
      mode: 'full',
      reason: 'local-vault',
    })
    expect(resolveAppMode({ localVaultPresent: true, brainMcpUrl: 'http://192.168.1.10:7862' })).toEqual({
      mode: 'full',
      reason: 'local-vault',
    })
  })

  it('defaults remote-only Mini settings to mini', () => {
    expect(resolveAppMode({ brainMcpUrl: 'http://192.168.1.10:7862' })).toEqual({
      mode: 'mini',
      reason: 'remote-mini',
    })
    expect(resolveAppMode({ replicaToken: 'scoped' })).toEqual({
      mode: 'mini',
      reason: 'remote-mini',
    })
    expect(resolveAppMode({ replicaUrl: 'http://192.168.1.10:7862', connectToken: 'tok' })).toEqual({
      mode: 'mini',
      reason: 'remote-mini',
    })
  })

  it('asks a fresh install which mode to use', () => {
    expect(resolveAppMode({})).toEqual({ mode: null, reason: 'fresh' })
    expect(resolveAppMode({ compileFlavour: 'full' })).toEqual({ mode: null, reason: 'fresh' })
  })

  it('keeps a legacy Mini compile on mini when nothing else is stored', () => {
    expect(resolveAppMode({ compileFlavour: 'mini' })).toEqual({
      mode: 'mini',
      reason: 'legacy-mini-build',
    })
  })

  it('does not treat empty strings as a configured vault or remote', () => {
    expect(hasLocalVaultConfigured({ lastIndexedVaultRoot: '  ' })).toBe(false)
    expect(hasRemoteMiniSettings({ brainMcpUrl: '', replicaToken: '   ' })).toBe(false)
  })
})

describe('embedded brain-core gating', () => {
  it('starts brain-core only in full mode', () => {
    expect(shouldStartEmbeddedBrain('full')).toBe(true)
    expect(shouldStartEmbeddedBrain('mini')).toBe(false)
    expect(shouldStartEmbeddedBrain(null)).toBe(false)
  })

  it('treats unset mode as Mini only for a legacy Mini compile', () => {
    expect(isMiniMode(null, 'full')).toBe(false)
    expect(isMiniMode(null, 'mini')).toBe(true)
    expect(isMiniMode('mini', 'full')).toBe(true)
    expect(isMiniMode('full', 'mini')).toBe(false)
  })
})
