// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { copyUiAfter, finishCopy, renderConnectCommand } from './connectCommand.js'

const TARGET = 'http://192.168.1.248:7865'
const TOKEN = `btk_${'C'.repeat(24)}`

describe('renderConnectCommand — draft input never throws', () => {
  it('survives character-by-character typing and only enables copy once the URL is valid', () => {
    let draft = ''
    for (const ch of TARGET) {
      draft += ch
      expect(() => renderConnectCommand({ url: draft, token: TOKEN })).not.toThrow()
      const view = renderConnectCommand({ url: draft, token: TOKEN })
      if (draft !== TARGET) {
        // Still incomplete: no command, and nothing that looks like Endpoint: /mcp.
        if (!view.copyEnabled) {
          expect(view.prompt ?? '').not.toMatch(/Endpoint:\s+\/mcp\b/)
        }
      }
    }
    const done = renderConnectCommand({ url: TARGET, token: TOKEN })
    expect(done.copyEnabled).toBe(true)
    expect(done.prompt).toContain(`${TARGET}/mcp`)
    expect(done.prompt).not.toContain(TOKEN)
  })

  it('treats a cleared field as no command', () => {
    const view = renderConnectCommand({ url: '', token: TOKEN })
    expect(view.copyEnabled).toBe(false)
    expect(view.prompt).toBeNull()
    expect(view.manual).toBeNull()
  })

  it('does not throw or enable copy for an empty, one-character, or malformed URL', () => {
    for (const url of ['', 'a', 'h', 'http://', 'http:///', 'not a url', 'ftp://files.example/brain']) {
      expect(() => renderConnectCommand({ url, token: TOKEN })).not.toThrow()
      const view = renderConnectCommand({ url, token: TOKEN })
      expect(view.copyEnabled).toBe(false)
      expect(view.prompt).toBeNull()
      expect(view.prompt ?? '').not.toContain('Endpoint:')
    }
  })

  it('builds a command for a valid URL even when that host is unreachable', () => {
    // 192.0.2.0/24 is documentation space. Nothing here opens a socket.
    const view = renderConnectCommand({ url: 'http://192.0.2.1:7865', token: TOKEN })
    expect(view.copyEnabled).toBe(true)
    expect(view.prompt).toContain('http://192.0.2.1:7865/mcp')
    expect(view.prompt).not.toContain(TOKEN)
  })

  it('catches the generator when a one-character token collides with the prompt', () => {
    expect(() => renderConnectCommand({ url: TARGET, token: 'a' })).not.toThrow()
    const view = renderConnectCommand({ url: TARGET, token: 'a' })
    expect(view.copyEnabled).toBe(false)
    expect(view.prompt).toBeNull()
    expect(view.error).toBe('connect command unavailable')
  })

  it('keeps the bearer out of the manual JSON the page renders', () => {
    const view = renderConnectCommand({ url: TARGET, token: TOKEN })
    const rendered = [view.prompt, view.error, view.manual?.fullFileJson, ...(view.manual?.variants.map((v) => v.json) ?? [])].join('\n')
    expect(rendered).not.toContain(TOKEN)
    expect(rendered).not.toContain(`Bearer ${TOKEN}`)
  })
})

describe('finishCopy — clipboard rejection is an error', () => {
  it('does not report Copied when writeText rejects', async () => {
    const outcome = await finishCopy(async () => {
      throw new Error('Write permission denied')
    }, 'connect-command')
    const ui = copyUiAfter(outcome, 'agent-prompt')
    expect(outcome.copied).toBe(false)
    expect(ui.copied).toBeNull()
    expect(ui.error).toMatch(/denied/)
    expect(ui.error).not.toMatch(/Copied|Skopiowane/)
    expect(`${ui.copied ?? ''} ${ui.error ?? ''}`).not.toMatch(/\bCopied\b/)
  })

  it('reports Copied only after writeText resolves', async () => {
    let wrote = ''
    const outcome = await finishCopy(async (text) => {
      wrote = text
    }, 'connect-command')
    const ui = copyUiAfter(outcome, 'agent-prompt')
    expect(wrote).toBe('connect-command')
    expect(ui.copied).toBe('agent-prompt')
    expect(ui.error).toBeNull()
  })
})

describe('Connect wires the draft command and the awaited copy helper', () => {
  const src = readFileSync(new URL('../../renderer/src/pages/Connect.tsx', import.meta.url), 'utf8')

  it('does not fire the clipboard write without waiting, and does not build the command inline', () => {
    expect(src).not.toMatch(/void navigator\.clipboard\.writeText/)
    expect(src).toContain('finishCopy')
    expect(src).toContain('renderConnectCommand')
    expect(src).toContain('committedBrainUrl')
    expect(src).not.toContain('buildAgentSetupPrompt(')
    expect(src).not.toContain('buildGenericSnippet(')
  })
})
