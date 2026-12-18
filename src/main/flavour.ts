// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Compile-time build flavour for the main process.
 *
 * Which binary this is. It is not the Brain target: a full Desktop can point
 * at a remote brain, and Mini is remote only because the call sites that talk
 * to a brain say so. Those decisions stay in index.ts. This module only names
 * the build, the window it opens, and the user-data directory it owns.
 *
 * Read once. Re-reading `MAIN_VITE_POMNIA_FLAVOUR` at each call site is how a
 * window and a data directory drift apart.
 */

export type MainFlavour = 'full' | 'mini'

export function mainFlavourFrom(raw: string | undefined): MainFlavour {
  return raw === 'mini' ? 'mini' : 'full'
}

export const MAIN_FLAVOUR: MainFlavour = mainFlavourFrom(import.meta.env?.MAIN_VITE_POMNIA_FLAVOUR)

export const IS_MINI = MAIN_FLAVOUR === 'mini'

export type WindowFrame = {
  width: number
  height: number
  minWidth: number
  minHeight: number
}

/**
 * Mini is two screens wide, not eight. The full app needs room for a
 * dashboard, a flow diagram and a document importer; Mini shows Connect and
 * Settings, and at 1180×800 both sit in a column of whitespace.
 */
export function windowFrameFor(flavour: MainFlavour): WindowFrame {
  if (flavour === 'mini') {
    return { width: 860, height: 700, minWidth: 720, minHeight: 560 }
  }
  return { width: 1180, height: 800, minWidth: 940, minHeight: 640 }
}

export type ProcessIdentity = {
  /** `app.setName` value. Full is the package name Electron already uses. */
  appName: string
  /** Directory under `app.getPath('appData')`. */
  userDataDirName: string
  /**
   * Mini must retarget userData before `whenReady`, because Electron derives
   * it from the shared package name `pomnia` and would otherwise sit in the
   * full app's directory. Full must not: retargeting it would move a working
   * install.
   */
  retargetUserData: boolean
}

export function processIdentity(flavour: MainFlavour): ProcessIdentity {
  if (flavour === 'mini') {
    return { appName: 'pomnia-mini', userDataDirName: 'pomnia-mini', retargetUserData: true }
  }
  return { appName: 'pomnia', userDataDirName: 'pomnia', retargetUserData: false }
}
