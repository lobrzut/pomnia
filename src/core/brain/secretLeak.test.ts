// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Synthetic canaries. None of them may show up in the connect command the
 * page renders, or in anything the logger writes while that command is built.
 *
 * The password field is the place the person types the agent token. This
 * checks the command, the manual JSON next to it, and the log line — the
 * three places a secret leaves the field.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderConnectCommand } from './connectCommand.js'
import { buildAgentSetupPrompt } from './genericSnippet.js'
import { log, setLogSink } from '../log.js'

const connectToken = 'btk_connect_CANARY_7f3e91'
const adminToken = 'btk_admin_CANARY_7f3e91'
const replicaToken = 'btk_replica_CANARY_7f3e91'
const CANARIES = [connectToken, adminToken, replicaToken]

describe('connect command does not leak secrets', () => {
  const lines: string[] = []
  const orig = {
    log: console.log,
    warn: console.warn,
    error: console.error,
  }

  afterEach(() => {
    setLogSink(null)
    console.log = orig.log
    console.warn = orig.warn
    console.error = orig.error
    lines.length = 0
    vi.restoreAllMocks()
  })

  function armLogger(): void {
    setLogSink((_level, msg) => {
      lines.push(msg)
    })
    const capture = (...args: unknown[]): void => {
      lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
    }
    console.log = capture
    console.warn = capture
    console.error = capture
  }

  it('keeps canaries out of the rendered command and out of the logger', () => {
    armLogger()
    const view = renderConnectCommand({
      url: 'http://192.168.1.50:7865',
      token: connectToken,
    })
    // The prompt builder is also called on its own, the way a future caller
    // might, still under the same sink.
    const prompt = buildAgentSetupPrompt('http://192.168.1.50:7865', connectToken)
    log.info('connect command ready')
    log.warn('not writing this token into agent configs: it is an admin token')

    const surface = [
      view.prompt,
      view.error,
      view.manual?.endpoint,
      view.manual?.fullFileJson,
      ...(view.manual?.variants.map((v) => v.json) ?? []),
      prompt,
    ].join('\n')

    for (const secret of CANARIES) {
      expect(surface).not.toContain(secret)
      expect(lines.join('\n')).not.toContain(secret)
    }
    expect(view.copyEnabled).toBe(true)
    expect(view.prompt).toContain('http://192.168.1.50:7865/mcp')
  })

  it('drops a refused command without echoing the canary into the error or the log', () => {
    armLogger()
    // The address itself contains the secret, which is how the prompt guard fires.
    const leakedUrl = `http://192.168.1.50:7865/${connectToken}`
    const view = renderConnectCommand({ url: leakedUrl, token: connectToken })
    log.error('connect command refused')
    expect(view.copyEnabled).toBe(false)
    expect(view.prompt).toBeNull()
    expect(view.error ?? '').not.toContain(connectToken)
    expect(view.error ?? '').not.toContain(adminToken)
    expect(view.error ?? '').not.toContain(replicaToken)
    for (const secret of CANARIES) {
      expect(lines.join('\n')).not.toContain(secret)
    }
  })
})
