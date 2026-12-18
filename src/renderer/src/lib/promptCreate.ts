// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * What Mini should do with the answer to "add a prompt".
 *
 * Creating and editing used to be the same write. The server now refuses a
 * create when the name exists, and a response that did not create must not
 * be announced as a new prompt — that announcement was how an overwrite
 * looked like success. The existing prompt stays on disk; the screen offers
 * to open it.
 */

export type PromptCreateResult =
  | { name: string; created: boolean }
  | { error: string; detail: string }

export type PromptCreateView =
  | { kind: 'created' }
  | { kind: 'exists'; name: string }
  | { kind: 'error'; error: string; detail: string }

export function promptCreateView(name: string, result: PromptCreateResult): PromptCreateView {
  if ('error' in result) {
    if (result.error === 'conflict') return { kind: 'exists', name }
    return { kind: 'error', error: result.error, detail: result.detail }
  }
  if (result.created !== true) return { kind: 'exists', name }
  return { kind: 'created' }
}
