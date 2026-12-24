// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  desktopCliOutput,
  formatDesktopCliHelp,
  formatDesktopCliVersion,
  parseDesktopCliAction,
} from './desktopCli.js'

const indexSrc = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
const indexCode = indexSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('desktop CLI flags', () => {
  it('recognises --version / -v and --help / -h', () => {
    expect(parseDesktopCliAction(['/opt/Pomnia.AppImage', '--version'])).toBe('version')
    expect(parseDesktopCliAction(['/opt/Pomnia.AppImage', '-v'])).toBe('version')
    expect(parseDesktopCliAction(['/opt/Pomnia.AppImage', '-V'])).toBe('version')
    expect(parseDesktopCliAction(['electron', '.', '--help'])).toBe('help')
    expect(parseDesktopCliAction(['electron', '.', '-h'])).toBe('help')
  })

  it('ignores Chromium flags and a normal GUI launch', () => {
    expect(parseDesktopCliAction(['/opt/Pomnia.AppImage'])).toBeNull()
    expect(
      parseDesktopCliAction(['/opt/Pomnia.AppImage', '--no-sandbox', '--ozone-platform=wayland']),
    ).toBeNull()
  })

  it('prefers --help when both help and version are present', () => {
    expect(parseDesktopCliAction(['pomnia', '--version', '--help'])).toBe('help')
  })

  it('prints name and version, plus concise usage for --help', () => {
    expect(formatDesktopCliVersion('Pomnia', '0.2.2')).toBe('Pomnia 0.2.2')
    expect(desktopCliOutput('version', { name: 'Pomnia', version: '0.2.2' })).toBe('Pomnia 0.2.2')
    const help = formatDesktopCliHelp('Pomnia', '0.2.2')
    expect(help).toContain('Pomnia 0.2.2')
    expect(help).toContain('--help')
    expect(help).toContain('--version')
    expect(desktopCliOutput('help', { name: 'Pomnia', version: '0.2.2' })).toBe(help)
  })

  it('handles CLI flags in main before the single-instance lock or userData', () => {
    const cliAt = indexCode.indexOf('parseDesktopCliAction')
    const lockAt = indexCode.indexOf('requestSingleInstanceLock')
    const readyAt = indexCode.indexOf('app.whenReady')
    expect(cliAt).toBeGreaterThan(-1)
    expect(lockAt).toBeGreaterThan(-1)
    expect(readyAt).toBeGreaterThan(-1)
    expect(cliAt).toBeLessThan(lockAt)
    expect(cliAt).toBeLessThan(readyAt)
    expect(indexCode).toContain('installStdioEpipeGuard')
    expect(indexCode).toContain('safeWriteStdout')
    expect(indexCode).toMatch(/process\.exit\(0\)|app\.exit\(0\)/)
  })
})
