// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  IS_MINI,
  MAIN_FLAVOUR,
  mainFlavourFrom,
  processIdentity,
  windowFrameFor,
} from './flavour.js'

const indexSrc = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
const indexCode = indexSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const flavourSrc = readFileSync(new URL('./flavour.ts', import.meta.url), 'utf8')
const flavourCode = flavourSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('main-process flavour', () => {
  it('reads the build flavour once and treats anything else as full', () => {
    expect(mainFlavourFrom('mini')).toBe('mini')
    expect(mainFlavourFrom(undefined)).toBe('full')
    expect(mainFlavourFrom('full')).toBe('full')
    expect(mainFlavourFrom('Mini')).toBe('full')
    // This test process is not a Mini build.
    expect(MAIN_FLAVOUR).toBe('full')
    expect(IS_MINI).toBe(false)
    expect(flavourCode.match(/MAIN_VITE_POMNIA_FLAVOUR/g)).toHaveLength(1)
  })

  it('keeps compile-time flavour away from the Brain target', () => {
    // Window size and userData are which binary this is. `brainTarget` is a
    // setting index.ts applies later, including the places Mini forces remote.
    expect(flavourCode).not.toMatch(/brainTarget/)
    expect(indexCode).toMatch(/isMiniRuntime\(\) \? 'remote'/)
    expect(indexCode).toMatch(/isMiniRuntime\(\) \|\| next\.brainTarget === 'remote'/)
  })

  it('names the app and its user-data directory per flavour', () => {
    expect(processIdentity('full')).toEqual({
      appName: 'pomnia',
      userDataDirName: 'pomnia',
      retargetUserData: false,
    })
    expect(processIdentity('mini')).toEqual({
      appName: 'pomnia-mini',
      userDataDirName: 'pomnia-mini',
      retargetUserData: true,
    })
  })

  it('sizes the window per flavour, default and minimum', () => {
    expect(windowFrameFor('full')).toEqual({
      width: 1180,
      height: 800,
      minWidth: 940,
      minHeight: 640,
    })
    expect(windowFrameFor('mini')).toEqual({
      width: 860,
      height: 700,
      minWidth: 720,
      minHeight: 560,
    })
  })

  it('index.ts uses that one constant and does not re-read the env var', () => {
    expect(indexCode).not.toContain('MAIN_VITE_POMNIA_FLAVOUR')
    expect(indexCode).toContain("windowFrameFor(isMiniRuntime() ? 'mini' : 'full')")
    expect(indexCode).toContain('processIdentity(MAIN_FLAVOUR)')
    expect(indexCode).toContain('identity.retargetUserData')
    expect(indexCode).toContain("app.setName(identity.appName)")
    expect(indexCode).toContain("join(app.getPath('appData'), identity.userDataDirName)")
  })
})
