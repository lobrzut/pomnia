#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Refuse to pack Pomnia Mini unless out/main is actually the Mini bundle.
 *
 * `build:mini:linux` runs this after `build:mini:bundle` and before
 * `pack:mini:linux`. Windows `release:mini` calls the same function.
 * A full-flavour electron-vite build still writes out/main; without
 * `pomnia-mini` in that JavaScript the pack would ship the wrong app
 * under the Mini name.
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { assertMiniBundle } from './lib/assertMiniBundle.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

try {
  assertMiniBundle(root)
} catch (err) {
  console.error(`✗ ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
}
console.log('✔ bundle is Mini (pomnia-mini userData)')
