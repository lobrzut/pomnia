// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Shared Mini-bundle gate for Windows zip packaging and Linux AppImage packaging.
 *
 * `--mode mini` is load-bearing. Without `.env.mini`, electron-vite builds the
 * full app and a later pack step would still name the artifact PomniaMini.
 * The full app's userData path is `pomnia`; Mini's is `pomnia-mini`, and a
 * full build constant-folds that branch away. Only `.js` output counts — a
 * source map that still mentions the string is not the bundle.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export function assertMiniBundle(rootDir: string): void {
  const mainDir = join(rootDir, 'out', 'main')
  if (!existsSync(mainDir)) {
    throw new Error('missing out/main — the Mini bundle did not build')
  }
  let hit = false
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) {
        walk(p)
        continue
      }
      if (!name.endsWith('.js')) continue
      if (readFileSync(p, 'utf8').includes('pomnia-mini')) hit = true
    }
  }
  walk(mainDir)
  if (!hit) {
    throw new Error(
      'out/main has no pomnia-mini userData path — this bundle is not Mini.\n' +
        '  .env.mini must be applied (--mode mini, envDir at the repo root). Refusing to pack it.',
    )
  }
}
