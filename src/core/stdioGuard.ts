// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Desktop launchers, systemd, and piped shells can close stdout/stderr while
 * the process is still running. The next console write then throws EPIPE (or
 * ERR_STREAM_DESTROYED) and, in Electron main, pops an uncaught-exception dialog.
 */

const IGNORABLE_STDIO_CODES = new Set(['EPIPE', 'ERR_STREAM_DESTROYED'])

export function isIgnorableStdioError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const code = (err as { code?: unknown }).code
  return typeof code === 'string' && IGNORABLE_STDIO_CODES.has(code)
}

function onStdioError(err: NodeJS.ErrnoException): void {
  if (isIgnorableStdioError(err)) return
}

let installed = false

/** Swallow broken-pipe errors on stdout/stderr. Safe to call more than once. */
export function installStdioEpipeGuard(): void {
  if (installed) return
  installed = true
  process.stdout.on('error', onStdioError)
  process.stderr.on('error', onStdioError)
}

/** Write a line to stdout; a closed pipe must not crash the process. */
export function safeWriteStdout(text: string): void {
  const line = text.endsWith('\n') ? text : `${text}\n`
  try {
    process.stdout.write(line)
  } catch (err) {
    if (!isIgnorableStdioError(err)) throw err
  }
}
