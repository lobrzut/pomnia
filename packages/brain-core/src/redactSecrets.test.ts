// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { describe, expect, it } from 'vitest'

import { REDACTED, redactSecrets } from './redactSecrets.js'
import { mcpQueryDetail } from './mcp/server.js'

const PEM = `-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA0YhT3s
-----END RSA PRIVATE KEY-----`

describe('redactSecrets — secret classes', () => {
  it('redacts PEM private key blocks', () => {
    const out = redactSecrets(`key follows\n${PEM}\nend`)
    expect(out).toContain(REDACTED)
    expect(out).not.toContain('BEGIN RSA PRIVATE KEY')
    expect(out).not.toContain('MIIEowIBAAKCAQEA0YhT3s')
  })

  it('redacts prefixed platform tokens', () => {
    const samples = [
      'ghp_abcdefghijklmnopqrstuvwxyz1234',
      'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz',
      'glpat-abcdefghijklmnopqrstuv',
      'AKIAIOSFODNN7EXAMPLE',
      'ASIAIOSFODNN7EXAMPLE',
      'AIzaSyA-abcdefghijklmnopqrstuvwxyz123',
      'xoxb-1234567890-abcdefghij',
      'hf_abcdefghijklmnopqrstuvwxyz1234',
      'npm_abcdefghijklmnopqrstuvwxyz1234',
      'sk_live_abcdefghijk',
      'sk_test_abcdefghijk',
      'whsec_abcdefghijk',
      'sk-abcdefghijklmnopqrstuvwxyz1234',
      'btk_pomniaToken99',
    ]
    for (const s of samples) {
      const out = redactSecrets(`token ${s} here`)
      expect(out, s).toContain(REDACTED)
      expect(out, s).not.toContain(s)
    }
  })

  it('redacts JWTs, Telegram bot tokens, and webhook URLs', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
    const telegram = '123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
    const slack = 'https://hooks.slack.com/services/T000/B000/XXXXXXXXXXXXXXXXXXXXXXXX'
    const discord = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz'
    for (const s of [jwt, telegram, slack, discord]) {
      const out = redactSecrets(`see ${s}`)
      expect(out, s).toContain(REDACTED)
      expect(out, s).not.toContain(s)
    }
  })

  it('redacts URL credentials, auth headers, curl -u, and mysql -p', () => {
    const cases = [
      'postgres://alice:s3cretPass@db.internal:5432/app',
      'Authorization: Bearer abcdefghijklmnop',
      'Authorization: Basic dXNlcjpwYXNz',
      'Authorization: Token abcdefghijklmnop',
      'curl -u alice:s3cretPass https://example.test',
      'mysql -pSuperSecret -e "select 1"',
    ]
    for (const s of cases) {
      const out = redactSecrets(s)
      expect(out, s).toContain(REDACTED)
      expect(out, s).not.toMatch(/s3cretPass|abcdefghijklmnop|dXNlcjpwYXNz|SuperSecret/)
    }
  })

  it('redacts key-value secret assignments', () => {
    const out = redactSecrets('password=hunter2 api_key: live-key-value secret: topsecret token=abc123xyz')
    expect(out).toContain(`password=${REDACTED}`)
    expect(out).toContain(`api_key: ${REDACTED}`)
    expect(out).toContain(`secret: ${REDACTED}`)
    expect(out).toContain(`token=${REDACTED}`)
    expect(out).not.toMatch(/hunter2|live-key-value|topsecret|abc123xyz/)
  })
})

describe('redactSecrets — false-positive resistance', () => {
  it('leaves ordinary prose, env refs, placeholders, paths, and SHAs alone', () => {
    const keep = [
      'token usage is high this week',
      'password manager notes',
      'secret sauce of the recipe',
      'password=$DB_PASS',
      'api_key=${API_KEY}',
      'token=<placeholder>',
      'secret=***',
      'password=[REDACTED]',
      'token=process.env.GITHUB_TOKEN',
      'api_key=env.HF_TOKEN',
      'src/core/brain/distill.ts',
      'packages/brain-core/src/mcp/server.ts',
      'c99ef5cb9b7c6746eed8bd854fbb00822b386ad5',
      'Bearer $TOKEN',
      'curl -u alice:$PASS https://example.test',
      'mysql -p',
    ]
    for (const s of keep) {
      expect(redactSecrets(s), s).toBe(s)
    }
  })
})

describe('mcpQueryDetail redacts before the 48-char log cut', () => {
  it('does not leak a token that would otherwise survive truncation', () => {
    const token = 'ghp_abcdefghijklmnopqrstuvwxyz1234567890ABCD'
    const query = `find ${token} in the vault notes please`
    const detail = mcpQueryDetail('search_library', { query })
    expect(detail).toBeDefined()
    expect(detail!).not.toContain('ghp_')
    expect(detail!).not.toContain(token)
    expect(detail!).toContain(REDACTED)
    expect(detail!.length).toBeLessThanOrEqual(48)
  })
})
