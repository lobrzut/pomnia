// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { assertMiniBundle } from './assertMiniBundle.ts'

function bundle(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'pomnia-mini-bundle-'))
  for (const [rel, body] of Object.entries(files)) {
    const full = join(root, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, body)
  }
  return root
}

describe('assertMiniBundle', () => {
  it('stops packaging when the bundle is the unified app', () => {
    // Unified main still mentions pomnia-mini for migration. That must not
    // let a Mini pack continue.
    const root = bundle({
      'out/main/index.js':
        'const MAIN_FLAVOUR = mainFlavourFrom(__vite_import_meta_env__?.MAIN_VITE_POMNIA_FLAVOUR)\n' +
        "const src = join(appData, 'pomnia-mini')\n",
      'out/main/index.js.map': "const foldedAway = 'pomnia-mini'\n",
    })
    expect(() => assertMiniBundle(root)).toThrow(/Refusing to pack/)
  })

  it('passes a Mini bundle that folded the Mini compile flavour', () => {
    const root = bundle({
      'out/main/index.js': 'function mainFlavourFrom(raw) {\n  return "mini";\n}\n',
      'out/main/chunks/mini.js': "app.setPath('userData', join(appData, 'pomnia-mini'))\n",
    })
    expect(() => assertMiniBundle(root)).not.toThrow()
  })

  it('stops packaging when the Mini bundle was not built', () => {
    const root = mkdtempSync(join(tmpdir(), 'pomnia-mini-empty-'))
    expect(() => assertMiniBundle(root)).toThrow(/missing out\/main/)
  })
})
