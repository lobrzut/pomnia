// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * What the Connect page may show and copy while the address is still a draft.
 *
 * The generators throw on an invalid URL and throw again when the bearer
 * would be written into the prompt. Both are right. Neither may run as an
 * uncaught call during render: a one-character address, or a one-character
 * token that happens to occur in the prose, used to take the whole page down
 * and the copy button still reported success.
 */
import { committedBrainUrl } from './brainTarget.js'
import {
  buildAgentSetupPrompt,
  buildGenericSnippet,
  type GenericSnippet,
  type OS,
} from './genericSnippet.js'

export interface ConnectCommandView {
  prompt: string | null
  /** Manual JSON shapes. The bearer is not in them — the prompt is pasted into chats. */
  manual: GenericSnippet | null
  copyEnabled: boolean
  /** Generator refusal. Never contains the token. */
  error: string | null
}

export function renderConnectCommand(input: {
  url: string
  token?: string
  os?: OS
}): ConnectCommandView {
  const url = committedBrainUrl(input.url)
  if (!url) return { prompt: null, manual: null, copyEnabled: false, error: null }
  try {
    // Shapes only. The token is passed to the prompt so its leak guard still
    // runs; it is not passed into the JSON that this page renders.
    const manual = buildGenericSnippet(url, undefined, input.os)
    const prompt = buildAgentSetupPrompt(url, input.token, input.os)
    return { prompt, manual, copyEnabled: true, error: null }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'connect command unavailable'
    const secret = input.token?.trim()
    const error = secret && message.includes(secret) ? 'connect command unavailable' : message
    return { prompt: null, manual: null, copyEnabled: false, error }
  }
}

export interface CopyOutcome {
  copied: boolean
  error: string | null
}

/** Await the clipboard. Success is only the resolved case. */
export async function finishCopy(
  writeText: (text: string) => Promise<void>,
  text: string,
): Promise<CopyOutcome> {
  try {
    await writeText(text)
    return { copied: true, error: null }
  } catch (e) {
    return { copied: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** What the copy control shows after `finishCopy`. A rejection is an error, not "Copied". */
export function copyUiAfter(
  outcome: CopyOutcome,
  key: string,
): { copied: string | null; error: string | null } {
  if (!outcome.copied) return { copied: null, error: outcome.error ?? 'copy failed' }
  return { copied: key, error: null }
}
