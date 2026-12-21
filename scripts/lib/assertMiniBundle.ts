// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Shared Mini-bundle gate for Windows zip packaging and Linux AppImage packaging.
 *
 * `--mode mini` is load-bearing. Without `.env.mini`, electron-vite builds the
 * unified app. That unified bundle still mentions `pomnia-mini` (legacy
 * identity + migration), so the old string search is no longer enough.
 * A Mini pack must show the compile-time Mini flavour folded in.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

function isMiniCompile(js: string): boolean {
  // `--mode mini` constant-folds mainFlavourFrom() to `return "mini"`.
  // A unified build keeps the runtime branch: `raw === "mini" ? "mini" : "full"`.
  return /function mainFlavourFrom\([^)]*\) \{\s*return ["']mini["'];\s*\}/.test(js)
}

export function assertMiniBundle(rootDir: string): void {
  const mainDir = join(rootDir, 'out', 'main')
  if (!existsSync(mainDir)) {
    throw new Error('missing out/main — the Mini bundle did not build')
  }
  let miniFlavour = false
  let miniUserData = false
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) {
        walk(p)
        continue
      }
      if (!name.endsWith('.js')) continue
      const js = readFileSync(p, 'utf8')
      if (isMiniCompile(js)) miniFlavour = true
      if (js.includes('pomnia-mini')) miniUserData = true
    }
  }
  walk(mainDir)
  if (!miniFlavour || !miniUserData) {
    throw new Error(
      'out/main is not a Mini compile — unified builds keep both modes and must not be packed as PomniaMini.\n' +
        '  .env.mini must be applied (--mode mini, envDir at the repo root). Refusing to pack it.',
    )
  }
}
