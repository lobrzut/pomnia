// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Rewrite the Pomnia-managed MCP server block in agent configs that already
 * exist. Leaves unrelated servers (e.g. comfyui) untouched. Does not create
 * new client files.
 */
import { promises as fs } from 'node:fs'
import { CLIENTS, buildSnippet, type BrainTarget, type ClientId } from './snippet.js'
import { repairReason } from './mcpRepair.js'
import { POMNIA_KEYS, __testPickUrl } from './status.js'
import type { TokenRole } from './tokenRole.js'
import type { OS } from '../model.js'

export const MCP_MANAGED_KEYS = [
  'pomnia',
  'pomnia-vault',
  'pomnia-library',
  'brain-rag',
  'brain-vault',
  'brain-library',
] as const

function pickUrl(srv: unknown): string | undefined {
  if (!srv || typeof srv !== 'object') return undefined
  const o = srv as Record<string, unknown>
  if (typeof o.url === 'string') return o.url
  if (typeof o.serverUrl === 'string') return o.serverUrl
  if (Array.isArray(o.args)) {
    const arg = o.args.find((a) => typeof a === 'string' && /^https?:\/\//.test(a))
    if (typeof arg === 'string') return arg
  }
  return undefined
}

function managedUrl(mcp: Record<string, unknown>): string | undefined {
  for (const key of MCP_MANAGED_KEYS) {
    const url = pickUrl(mcp[key])
    if (url) return url
  }
  return undefined
}

export function mergeManagedServers(
  existing: Record<string, unknown>,
  nextManaged: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...existing }
  for (const key of MCP_MANAGED_KEYS) delete out[key]
  return { ...out, ...nextManaged }
}

export interface SyncMcpResult {
  updated: Array<{ id: ClientId; path: string; from?: string; to: string }>
  skipped: Array<{ id: ClientId; reason: string }>
}

/** Deterministic shape for comparison: key order must not decide equality. */
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable)
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return Object.keys(o)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = stable(o[k])
        return acc
      }, {})
  }
  return v
}

/**
 * Does the managed part of this config already say exactly what we would write?
 *
 * Only the keys we manage are compared. Someone else's servers in the same
 * file are theirs, and a difference there is not a reason to rewrite ours.
 */
function sameManagedBlock(
  current: Record<string, unknown>,
  next: Record<string, unknown>,
): boolean {
  for (const key of Object.keys(next)) {
    if (JSON.stringify(stable(current[key])) !== JSON.stringify(stable(next[key]))) return false
  }
  return true
}

/** Our own server object in a client's config, whichever key it lives under. */
function managedEntry(mcp: Record<string, unknown>): unknown {
  for (const key of POMNIA_KEYS) {
    if (mcp[key]) return mcp[key]
  }
  return mcp['brain-rag'] ?? undefined
}

/** URL and token as that client would actually use them. */
function readEntry(entry: unknown): { url?: string; token?: string } {
  const v = __testPickUrl(entry)
  return { url: v.url, token: v.token }
}

export async function syncManagedMcpConfigs(opts: {
  brainUrl: string
  target: BrainTarget
  token?: string
  /**
   * What `token` is, asked of the server by the caller.
   *
   * Supplied rather than probed here because this function is filesystem-only
   * and its tests run with no server; `main/index.ts` already imports
   * `probeTokenRole` and asks once, where the URL and the token live. Absent
   * means "not established" and is treated as safe-to-write, which keeps every
   * existing caller behaving as before.
   */
  tokenRole?: TokenRole
  os?: OS
  home?: string
}): Promise<SyncMcpResult> {
  const os = opts.os ?? (process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux')
  const home = opts.home ?? process.env.HOME ?? process.env.USERPROFILE ?? ''
  const updated: SyncMcpResult['updated'] = []
  const skipped: SyncMcpResult['skipped'] = []
  const brainUrl = opts.brainUrl.trim()
  if (!brainUrl) return { updated, skipped }

  for (const spec of CLIENTS) {
    const filePath = spec.configPath(os, home)
    let raw: string
    try {
      raw = await fs.readFile(filePath, 'utf8')
    } catch {
      skipped.push({ id: spec.id, reason: 'config file does not exist' })
      continue
    }
    let data: unknown
    try {
      data = JSON.parse(raw)
    } catch {
      skipped.push({ id: spec.id, reason: 'could not parse JSON' })
      continue
    }
    if (!data || typeof data !== 'object') {
      skipped.push({ id: spec.id, reason: 'not an object' })
      continue
    }
    const root = data as Record<string, unknown>
    const mcp = (root[spec.mcpKey] as Record<string, unknown> | undefined) ?? {}
    if (typeof mcp !== 'object' || Array.isArray(mcp)) {
      skipped.push({ id: spec.id, reason: `expected object at ${spec.mcpKey}` })
      continue
    }
    const current = managedUrl(mcp)
    if (!current) {
      skipped.push({ id: spec.id, reason: 'no Pomnia-managed server block' })
      continue
    }

    /*
     * An admin token never goes into an agent's config.
     *
     * `mcpTokens.ts` has always said so: an admin token "must never be pasted
     * into those configs — it would put the right to change server behaviour
     * and mint further tokens into six files on disk". Nothing enforced it, and
     * on 2026-09-15 it happened for real — all three callers hand this function
     * the app's `connectToken`, which in Mini is the admin token, and opening
     * Connect wrote it into three Antigravity configs.
     *
     * Skipping, not writing a token-less entry: a remote block with no
     * Authorization fails auth on the very next call, and yesterday's working
     * config beats today's broken one.
     */
    if (opts.target === 'remote' && opts.token && (opts.tokenRole === 'admin' || opts.tokenRole === 'scoped')) {
      skipped.push({
        id: spec.id,
        reason: 'refusing to write an admin or scoped token into an agent config — mint an agent token first',
      })
      continue
    }
    const snippet = buildSnippet(
      spec.id,
      brainUrl,
      os,
      home,
      opts.target === 'remote' ? opts.token : undefined,
      opts.target,
    )
    const nextManaged = JSON.parse(snippet.mergeJson) as Record<string, unknown>

    // Compare the whole block, not just the address.
    //
    // This used to skip whenever the URL already matched, which sounds right
    // and quietly made upgrades unable to repair anything else. A Claude
    // Desktop entry written by an older build kept `command: "npx"` and a
    // `--header "Authorization: Bearer …"` with a space in it -- the two
    // Windows faults fixed in 0.1.71, which between them produce
    // `'C:\Program' is not recognized` and an empty Authorization header. The
    // address in that entry was perfectly correct, so every later version
    // looked at it, agreed, and left the break in place. The user upgrades,
    // nothing changes, and MCP is broken again for reasons the app has already
    // been taught to fix.
    //
    // Stable key order both sides, so a rewrite means a real difference rather
    // than JSON.stringify visiting properties in another order.
    const verdict = repairReason(managedEntry(mcp), readEntry(managedEntry(mcp)), {
      brainUrl,
      target: opts.target,
      os,
    })
    if (!verdict) {
      skipped.push({ id: spec.id, reason: 'no defect to repair' })
      continue
    }

    const merged = mergeManagedServers(mcp, nextManaged)
    const nextRoot = { ...root, [spec.mcpKey]: merged }
    await fs.writeFile(filePath, `${JSON.stringify(nextRoot, null, 2)}\n`, 'utf8')
    updated.push({ id: spec.id, path: filePath, from: current, to: `${brainUrl.replace(/\/+$/, '')}/mcp` })
  }
  return { updated, skipped }
}
