// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const indexSrc = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
const indexCode = indexSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const ensureSrc = readFileSync(new URL('./ensureBrain.ts', import.meta.url), 'utf8')

describe('runtime mode lifecycle', () => {
  it('migrates appMode after settings load and before the window opens', () => {
    const loadAt = indexCode.indexOf('await loadAppSettings()')
    const migrateAt = indexCode.indexOf('await migrateAppModeIfNeeded()')
    const windowAt = indexCode.indexOf('registerIpc()\n  createWindow()')
    expect(loadAt).toBeGreaterThan(-1)
    expect(migrateAt).toBeGreaterThan(loadAt)
    expect(windowAt).toBeGreaterThan(migrateAt)
  })

  it('refuses to start embedded brain-core unless Full mode allows it', () => {
    expect(indexCode).toContain("trustedHandle('brainCore:start'")
    expect(indexCode).toMatch(/brainCore:start[\s\S]*embeddedBrainAllowed\(\)/)
    expect(indexCode).toContain('if (!embeddedBrainAllowed()) return')
    expect(ensureSrc).toContain('if (!embeddedBrainAllowed())')
  })

  it('stops brain-core when switching to Mini and can relaunch', () => {
    expect(indexCode).toContain("trustedHandle('app:setMode'")
    expect(indexCode).toMatch(/next === 'mini'[\s\S]*brainCore\.stop\(\)/)
    expect(indexCode).toContain('app.relaunch()')
  })
})
