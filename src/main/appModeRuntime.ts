// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Apply runtime appMode against Electron userData and app-settings.
 *
 * Pure resolution lives in appMode.ts. This module reads the disk signals
 * the resolver needs, persists a migrated mode, and answers "is this Mini
 * right now?" for the rest of the main process.
 */

import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

import { log } from '@core/log.js'
import { getAppSettings, setAppSettings } from './appSettings.js'
import {
  isMiniMode,
  resolveAppMode,
  shouldStartEmbeddedBrain,
  type AppMode,
} from './appMode.js'
import { MAIN_FLAVOUR } from './flavour.js'

function localVaultPresent(userData: string, lastIndexedVaultRoot?: string): boolean {
  if (lastIndexedVaultRoot && existsSync(lastIndexedVaultRoot)) return true
  if (existsSync(join(userData, 'brain-core-data'))) return true
  if (existsSync(join(userData, 'vault'))) return true
  return false
}

/**
 * Returning Mini users kept settings under `pomnia-mini`. The unified app
 * owns `pomnia`. Copy missing files once so a Mini-only machine does not
 * look like a fresh install. Never overwrite an existing Desktop tree.
 */
export async function migrateMiniUserDataIfNeeded(): Promise<void> {
  if (MAIN_FLAVOUR === 'mini') return
  const dest = app.getPath('userData')
  const src = join(app.getPath('appData'), 'pomnia-mini')
  if (src === dest) return
  try {
    await fs.access(src)
  } catch {
    return
  }
  try {
    await fs.access(join(dest, 'app-settings.json'))
    return
  } catch {
    /* dest has no settings yet */
  }
  await fs.mkdir(dest, { recursive: true })
  let copied = 0
  for (const name of await fs.readdir(src)) {
    const from = join(src, name)
    const to = join(dest, name)
    try {
      await fs.access(to)
      continue
    } catch {
      /* missing in dest */
    }
    try {
      await fs.cp(from, to, { recursive: true })
      copied++
    } catch (e) {
      log.warn(`mini userData migrate: left ${name} in pomnia-mini (${(e as Error).message})`)
    }
  }
  if (copied) log.info(`mini userData: copied ${copied} item(s) from pomnia-mini`)
}

export function currentAppMode(): AppMode | null {
  const settings = getAppSettings()
  const resolved = resolveAppMode({
    ...settings,
    localVaultPresent: localVaultPresent(app.getPath('userData'), settings.lastIndexedVaultRoot),
    compileFlavour: MAIN_FLAVOUR,
  })
  return resolved.mode
}

export function isMiniRuntime(): boolean {
  return isMiniMode(currentAppMode(), MAIN_FLAVOUR)
}

export function embeddedBrainAllowed(): boolean {
  const mode = currentAppMode()
  if (mode === 'mini') return false
  if (mode === 'full') return true
  // Unset mode on a unified build is a fresh install still on the picker.
  // Existing tests and a Desktop compile still treat that as Full until Mini
  // is chosen. A legacy Mini compile stays Mini.
  return MAIN_FLAVOUR !== 'mini'
}

/** Persist a migrated mode. Fresh installs stay unset so the picker can run. */
export async function migrateAppModeIfNeeded(): Promise<AppMode | null> {
  const settings = getAppSettings()
  const resolved = resolveAppMode({
    ...settings,
    localVaultPresent: localVaultPresent(app.getPath('userData'), settings.lastIndexedVaultRoot),
    compileFlavour: MAIN_FLAVOUR,
  })
  if (resolved.mode && settings.appMode !== resolved.mode) {
    await setAppSettings({ appMode: resolved.mode })
    log.info(`appMode: ${resolved.mode} (${resolved.reason})`)
  }
  return resolved.mode
}

export async function applyAppMode(mode: AppMode): Promise<AppMode> {
  await setAppSettings({ appMode: mode })
  return mode
}
