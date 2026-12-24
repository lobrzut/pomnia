// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * `--version` / `--help` for the packaged desktop binary.
 *
 * These must be answered before the single-instance lock, any window, or
 * userData: `Pomnia.AppImage --version` is a CLI question, not a launch.
 */

export type DesktopCliAction = 'help' | 'version'

const HELP_FLAGS = new Set(['--help', '-h'])
const VERSION_FLAGS = new Set(['--version', '-v', '-V'])

export function parseDesktopCliAction(argv: readonly string[]): DesktopCliAction | null {
  // argv[0] is the executable. Scan the rest so Chromium flags around ours
  // (`--no-sandbox --version`) still match. Help wins if both are present.
  let version = false
  for (const raw of argv.slice(1)) {
    if (HELP_FLAGS.has(raw)) return 'help'
    if (VERSION_FLAGS.has(raw)) version = true
  }
  return version ? 'version' : null
}

export function formatDesktopCliVersion(name: string, version: string): string {
  return `${name} ${version}`
}

export function formatDesktopCliHelp(name: string, version: string): string {
  return [
    `${name} ${version}`,
    '',
    `Usage: ${name} [options]`,
    '',
    '  -h, --help       Show this help and exit',
    '  -v, --version    Print version and exit',
    '',
  ].join('\n')
}

export function desktopCliOutput(
  action: DesktopCliAction,
  identity: { name: string; version: string },
): string {
  return action === 'help'
    ? formatDesktopCliHelp(identity.name, identity.version)
    : formatDesktopCliVersion(identity.name, identity.version)
}
