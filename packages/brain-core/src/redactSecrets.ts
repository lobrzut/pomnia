// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Strip secrets from text before it is persisted or logged.
 *
 * Distillation and session saves keep concrete commands and configs on
 * purpose. Those same strings often carry tokens, PEM blocks, and
 * `password=` assignments. Redact first, then truncate — a 48-char log
 * slice of a live token is still a leak.
 */

export const REDACTED = '[REDACTED]'

const PEM_BLOCK =
  /-----BEGIN [A-Z0-9][A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9][A-Z0-9 ]*PRIVATE KEY-----/g

const PREFIXED_TOKENS: RegExp[] = [
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bglpat-[A-Za-z0-9_-]{16,}\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bhf_[A-Za-z0-9]{20,}\b/g,
  /\bnpm_[A-Za-z0-9]{20,}\b/g,
  /\bsk_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  /\bwhsec_[A-Za-z0-9+/=]{8,}\b/g,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bbtk_[A-Za-z0-9_-]{8,}\b/g,
]

const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g

const TELEGRAM_BOT = /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g

const SLACK_WEBHOOK = /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_+-]+/gi

const DISCORD_WEBHOOK =
  /https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/gi

const URL_CREDS = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi

const AUTH_HEADER =
  /\b((?:Authorization|Proxy-Authorization)\s*:\s*(?:Basic|Token|Bearer)\s+)(\S+)/gi

const BEARER = /\b(Bearer\s+)(\S+)/gi

const CURL_USER = /((?:^|[\s"'`])(?:-u|--user)(?:\s+|=))(['"]?)([^\s'"]+):([^\s'"]+)\2/g

const MYSQL_PASSWORD = /\b((?:mysql|mysqldump|mysqladmin)\b[^\n]*?\s-p)(\S+)/gi

const KV_ASSIGN =
  /(["']?)((?:password|passwd|pwd|passphrase|api[_-]?key|apikey|secret|token|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key))\1(\s*[:=]\s*)(["']?)(\$\{[^}]+\}|\$[A-Za-z_][\w]*|[^"'\s,;}{]+)\4/gi

const PLACEHOLDER =
  /^(?:\$[A-Za-z_][\w]*|\$\{[^}]+\}|<[^>\s]+>|\*{3,}|\[REDACTED\]|process\.env\.[A-Za-z_][\w.]*|env\.[A-Za-z_][\w.]*)$/i

function stripQuotes(value: string): string {
  return value.trim().replace(/^['"]+|['"]+$/g, '')
}

/** True when the captured value is a variable, placeholder, or already redacted. */
export function isSecretPlaceholder(value: string): boolean {
  const v = stripQuotes(value)
  if (!v) return true
  if (PLACEHOLDER.test(v)) return true
  if (/^process\.env\./i.test(v) || /^env\./i.test(v)) return true
  return false
}

function redactPrefixed(text: string): string {
  let out = text
  for (const re of PREFIXED_TOKENS) {
    out = out.replace(re, REDACTED)
  }
  return out
}

function redactAuthValue(prefix: string, value: string): string {
  return isSecretPlaceholder(value) ? `${prefix}${value}` : `${prefix}${REDACTED}`
}

/**
 * Replace common secret shapes with `[REDACTED]`.
 *
 * Placeholders and ordinary prose (`token usage`, `password manager`,
 * `secret sauce`) are left alone. Call this before any truncation.
 */
export function redactSecrets(text: string): string {
  if (!text) return text

  let out = text.replace(PEM_BLOCK, REDACTED)
  out = out.replace(SLACK_WEBHOOK, REDACTED)
  out = out.replace(DISCORD_WEBHOOK, REDACTED)
  out = out.replace(URL_CREDS, (_m, scheme: string) => `${scheme}${REDACTED}@`)
  out = redactPrefixed(out)
  out = out.replace(JWT, REDACTED)
  out = out.replace(TELEGRAM_BOT, REDACTED)
  out = out.replace(AUTH_HEADER, (_m, prefix: string, value: string) => redactAuthValue(prefix, value))
  out = out.replace(BEARER, (_m, prefix: string, value: string) => redactAuthValue(prefix, value))
  out = out.replace(CURL_USER, (full, flag: string, quote: string, user: string, pass: string) => {
    if (isSecretPlaceholder(pass) || isSecretPlaceholder(user)) return full
    return `${flag}${quote}${user}:${REDACTED}${quote}`
  })
  out = out.replace(MYSQL_PASSWORD, (full, prefix: string, pass: string) => {
    if (!pass || pass.startsWith('-') || isSecretPlaceholder(pass)) return full
    return `${prefix}${REDACTED}`
  })
  out = out.replace(
    KV_ASSIGN,
    (full, keyQuote: string, key: string, sep: string, valQuote: string, value: string) => {
      if (isSecretPlaceholder(value)) return full
      return `${keyQuote}${key}${keyQuote}${sep}${valQuote}${REDACTED}${valQuote}`
    },
  )
  return out
}

/** Redact every string in a list; empty input stays empty. */
export function redactSecretsList(items: string[]): string[] {
  return items.map((item) => redactSecrets(item))
}
