// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * MCP HTTP server — the entry point clients (Claude Code, Cursor, Antigravity, …)
 * hit at `POST /mcp` with JSON-RPC 2.0 messages.
 *
 * We use the low-level `Server` class from `@modelcontextprotocol/sdk` (not the
 * high-level `McpServer` wrapper) because our tool catalog is defined as plain
 * JSON schemas — the wrapper's `registerTool` expects Zod shapes, which would
 * force us to duplicate the schemas. Registering two request handlers
 * (ListTools + CallTool) is the same amount of code and keeps `tools/index.ts`
 * as the single source of truth for tool metadata.
 *
 * Transport: `StreamableHTTPServerTransport` in **stateless** mode
 * (`sessionIdGenerator: undefined`). SDK forbids reusing a stateless transport
 * across requests ("Stateless transport cannot be reused"), so we follow the
 * official `simpleStatelessStreamableHttp` pattern: **new Server + new
 * transport per POST/GET/DELETE `/mcp`**, then close both when the response
 * ends. Shared across requests: ToolContext (db/embedder) + `/healthz` /
 * `/mcp/activity`.
 */

import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http'
import { join } from 'node:path'

import { hostname } from 'node:os'

import { BRAIN_CORE_VERSION } from '../version.js'
import {
  claimVault as claimVaultFor,
  describeOwner,
  localWriterIdentity,
  resolveVaultOwnership,
  type OwnershipVerdict,
} from '../storage/vaultOwner.js'
import { checkVaultPresence, writeStamp, countVaultNotes } from '../storage/vaultStamp.js'
import { MAX_FILE_BYTES, SYNC_DIRS } from '../sync/paths.js'
import { buildSyncManifest } from '../sync/manifest.js'
import {
  applyFile,
  planSync,
  readSyncFile,
  type ManifestEntry,
} from '../sync/receive.js'
import { SyncIntakeTracker, sanitizePeerLabel } from '../sync/status.js'
import { MAX_BLOB_BYTES, BLOB_HASH_RE } from '../archive/paths.js'
import {
  applyArchiveBlob,
  applyArchiveManifest,
  listBlobHashes,
  planArchive,
} from '../archive/receive.js'
import {
  applyMergedManifest,
  type MergeableVaultManifest,
} from '../archive/manifestMerge.js'
import { handleAdmin, readAdminBody, sendAdmin, type AdminDeps } from '../admin/api.js'
import { resolveVaultLocation } from '../admin/vaultLocation.js'
import { readSettings } from '../admin/settings.js'
import { touchToken } from '../admin/tokens.js'
import {
  CSRF_HEADER,
  SESSION_COOKIE,
  clearCookie,
  createSessionStore,
  readCookie,
  sessionCookie,
} from '../admin/sessions.js'
import { authenticate, touchLogin } from '../admin/users.js'
import { collectOverview, createActivityRing, type ActivityRing } from '../admin/overview.js'
import { isPomniaService } from '../serviceName.js'
import { collectHealth, redactHealth } from '../health.js'
import { redactSecrets } from '../redactSecrets.js'
import { indexDir, indexFiles } from '../rag/indexer.js'
import { createReranker } from '../rag/rerank.js'
import { createDistillJob, parseConversation } from '../distill/index.js'
import { DEFAULT_DISTILL_MODEL } from '../distill/ollamaChat.js'
import { renderAdminPage } from './adminPage.js'
import { renderStatusPage } from './statusPage.js'
import { noteMcpBody, seenClients } from './clientRegistry.js'
import { APPLE_TOUCH_B64, FAVICON_ICO_B64, ICON_PNG_B64 } from './brandAssets.js'

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'

import type { BrainConfig } from '../config/index.js'
import { embedClientFromConfig } from '../rag/embed.js'
import { openDb } from '../storage/db.js'
import { defaultVaultConfig, vaultConfigFromRoot, type VaultConfig } from '../storage/vault.js'
import { createAuthGate, isLoopbackHost } from './auth.js'
import {
  mcpToolWriteScope,
  scopeDeniedBody,
  scopeDenialHint,
  scopeForRoute,
  toolNameFromMcpBody,
  type TokenScope,
} from './scopes.js'
import { clientAddress, requestIsHttps } from './clientAddress.js'
import { checkLoopbackRequestBoundary } from './requestBoundary.js'
import { callTool, listTools, type ToolContext } from './tools/index.js'
import { loadPrompts, renderPrompt } from './prompts.js'
import { listResourceTemplates, listResources, readResource } from './resources.js'
import { VaultFreshness } from './vaultFreshness.js'
import { UsageSignal } from '../rag/usageSignal.js'

/**
 * True when an existing brain-core already holds host:port.
 *
 * The question is identity, not health. This used to require `ok === true`,
 * which was harmless while `ok` meant "listening" — now that it means "can
 * actually answer", a brain-core with an empty index would fail to be
 * recognised, and the second instance would try to bind and die on EADDRINUSE
 * instead of adopting the first. So: 503 still counts, `service` decides.
 */
/**
 * Who is already on this port — not merely whether someone is.
 *
 * Asking only "is a Pomnia here?" is how a bare `brain-core` on a desktop
 * machine ends up adopting the desktop's own embedded brain: the port answers,
 * the service name matches, and the operator gets somebody else's vault while
 * the log reports a clean start. `vaultOwner` is what separates an orphan of
 * this install from a different install that happens to share a port.
 */
/** What to do about a port that is already taken. */
export type PortCollisionVerdict =
  | { action: 'adopt'; note: string }
  | { action: 'refuse'; message: string }
  | { action: 'rethrow' }

/**
 * Adopt an orphan of this install; refuse a stranger; stay out of the way when
 * the port is not Pomnia at all.
 *
 * The permissive middle — adopting when the other side reports no owner — is
 * deliberate. An instance still in start-up, or one older than this check, has
 * no owner to give, and refusing there would break restarts that work today.
 * The case worth catching is the one where both sides answer and disagree.
 */
export function decidePortCollision(opts: {
  port: number
  url: string
  other: { pomnia: boolean; owner: string | null }
  mine: string | null
}): PortCollisionVerdict {
  const { port, url, other, mine } = opts
  if (!other.pomnia) return { action: 'rethrow' }
  if (other.owner && mine && other.owner !== mine) {
    return {
      action: 'refuse',
      message:
        `port ${port} is already serving ${other.owner}, not ${mine} — ` +
        `that is a different Pomnia, not an orphan of this one. ` +
        `Start this instance on another port (--port / BRAIN_PORT), or stop the other first.`,
    }
  }
  return {
    action: 'adopt',
    note:
      `[pomnia-core] port ${port} in use; adopting existing brain-core at ${url}` +
      (other.owner ? ` (vault owner ${other.owner})` : ' (owner unreported)'),
  }
}

async function healthzIdentity(
  host: string,
  port: number,
): Promise<{ pomnia: boolean; owner: string | null }> {
  const url = `http://${host}:${port}/healthz`
  try {
    const ac = new AbortController()
    const t = setTimeout(() => ac.abort(), 1_500)
    try {
      const res = await fetch(url, { signal: ac.signal })
      const body = (await res.json().catch(() => null)) as {
        service?: string
        vaultOwner?: unknown
      } | null
      return {
        pomnia: isPomniaService(body?.service),
        owner: typeof body?.vaultOwner === 'string' ? body.vaultOwner : null,
      }
    } finally {
      clearTimeout(t)
    }
  } catch {
    return { pomnia: false, owner: null }
  }
}

export interface McpQueryEvent {
  tool: string
  detail?: string
}

export interface BrainServerOptions {
  config: BrainConfig
  onMcpQuery?: (ev: McpQueryEvent) => void
}

export interface BrainServer {
  start(): Promise<void>
  stop(): Promise<void>
  /** Live URL for logging / health checks. */
  readonly url: string
  /**
   * True when start() found EADDRINUSE but /healthz already served brain-core —
   * we adopt that listener (no second bind). Reindex IPC still works on our DB handle.
   */
  readonly adopted: boolean
  /** Update skills root at runtime (e.g. vault opened after brain start). */
  setSkillsRoot(path: string): void
  /**
   * Point knowledge vault at a new root and re-resolve ownership.
   * Async: verifies the path, reads the marker, then swaps context so a
   * foreign vault cannot inherit the previous root's writable bit.
   */
  setVaultRoot(path: string): Promise<void>
  /** Update Handshake proof phrase for MCP tool descriptions / profile preamble. */
  setHandshake(opts: { phrase: string; enabled: boolean }): void
  /** Update auto-checkpoint setting (Settings → autoCheckpointEnabled). */
  setAutoCheckpoint(enabled: boolean): void
  /** Toggle the token-saver: compact search hits by default (read_note for full text). */
  setCompactSearch(enabled: boolean): void
}

/**
 * Assemble a `BrainServer`. Nothing binds/opens until you call `.start()` — so
 * this is safe to call from Pomnia's Electron main and the standalone daemon
 * without spending resources up front.
 */
const MCP_QUERY_TOOLS = new Set([
  'search_library',
  'get_skill',
  'run_skill',
  'list_skills',
  'list_cli_skills',
])

export function mcpQueryDetail(tool: string, args: unknown): string | undefined {
  if (tool === 'search_library' && args && typeof args === 'object' && 'query' in args) {
    const q = redactSecrets(String((args as { query: unknown }).query).trim())
    if (q) return q.length > 48 ? `${q.slice(0, 47)}…` : q
  }
  if (tool === 'get_skill' && args && typeof args === 'object' && 'name' in args) {
    const n = redactSecrets(String((args as { name: unknown }).name).trim())
    if (n) return n.length > 48 ? `${n.slice(0, 47)}…` : n
  }
  return tool
}

let lastMcpActivity: { tool: string; detail?: string; ts: number } | null = null

/**
 * A window on recent calls, so the dashboard can answer "is anything actually
 * using this". Module-level alongside `lastMcpActivity` because both are fed
 * from the same place, and splitting them would let the two disagree.
 */
const activityRing: ActivityRing = createActivityRing(50)

function recordMcpActivity(ev: McpQueryEvent, actor?: string): void {
  const ts = Date.now()
  lastMcpActivity = { tool: ev.tool, detail: ev.detail, ts }
  activityRing.push({ tool: ev.tool, detail: ev.detail, ts, actor })
}

export function getMcpActivitySnapshot(): { last: typeof lastMcpActivity; recent: boolean } {
  const recent = lastMcpActivity != null && Date.now() - lastMcpActivity.ts < 10_000
  return { last: lastMcpActivity, recent }
}

/** Build a fresh MCP Server wired to shared ToolContext (stateless per-request). */
/**
 * `BRAIN_RERANK=on` turns the cross-encoder on.
 *
 * Default off, and deliberately not a settings toggle yet: it is a real cost
 * (~700 ms a search, measured) against a real gain (+7.6 points of recall@5 on
 * 302 LoCoMo questions), and which way that trades depends on whether this
 * server answers one person or five agents. Shipping it on by default would
 * make every existing install slower without asking.
 */
function rerankEnabled(): boolean {
  const v = (process.env.BRAIN_RERANK ?? '').trim().toLowerCase()
  return v === 'on' || v === '1' || v === 'true'
}

function createMcpServer(
  ctx: ToolContext,
  onMcpQuery?: (ev: McpQueryEvent) => void,
  /** Token name from the auth gate, so the dashboard can say *who* asked. */
  actor?: string,
): Server {
  const mcp = new Server(
    // What a client shows in its server list. Nothing keys off it -- an MCP
    // client addresses a server by the name the user gave it in their own
    // config -- so this is the half of the rename that costs nothing. The
    // machine-facing `service` field in /healthz is a different matter: five
    // call sites recognise a Pomnia server by it, and it moves only once
    // readers that accept both names are actually deployed.
    { name: 'pomnia-core', version: BRAIN_CORE_VERSION },
    // `prompts` is declared unconditionally: the library is a directory in the
    // vault, so it can appear between one request and the next, and a client
    // that never saw the capability would not come back to look.
    // `resources` is declared alongside the rest: the vault gains and loses
    // notes while the server runs, so a client that never saw the capability
    // would never come back to look.
    { capabilities: { tools: {}, prompts: {}, resources: {} } },
  )

  mcp.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: listTools(ctx) }))

  // The prompt library. Read from disk per request rather than cached: editing
  // a prompt should take effect on the next `/name`, not on the next restart.
  mcp.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: loadPrompts(ctx.vaultRoot).map((p) => ({
      name: p.name,
      description: p.description,
      arguments: p.arguments.map((a) => ({
        name: a.name,
        description: a.description,
        required: a.required,
      })),
    })),
  }))

  /*
   * Resources: the way to point at a note instead of describing it.
   *
   * Read from disk per request rather than cached. A vault gains notes while
   * the server runs — from this machine, and from every replica pushing into
   * it — and a list built at boot would be wrong by lunchtime.
   */
  mcp.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: listResources(ctx.vaultRoot),
  }))

  mcp.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({
    resourceTemplates: listResourceTemplates(),
  }))

  mcp.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    const got = readResource(ctx.vaultRoot, req.params.uri)
    if ('error' in got) throw new Error(got.error)
    // Remember what we handed out and its hash, so a later tool call can warn
    // the reader if this note changes underneath them.
    const label = req.params.uri.replace(/^pomnia:\/\//, '')
    ctx.freshness?.served_(label, got.text)
    return { contents: [got] }
  })

  mcp.setRequestHandler(GetPromptRequestSchema, async (req) => {
    const name = req.params.name
    const def = loadPrompts(ctx.vaultRoot).find((p) => p.name === name)
    if (!def) throw new Error(`unknown prompt: ${name}`)
    return {
      description: def.description,
      messages: [
        {
          role: 'user' as const,
          content: { type: 'text' as const, text: renderPrompt(def, req.params.arguments ?? {}) },
        },
      ],
    }
  })

  mcp.setRequestHandler(CallToolRequestSchema, async (req) => {
    const toolName = req.params.name
    const toolArgs = req.params.arguments ?? {}
    if (MCP_QUERY_TOOLS.has(toolName)) {
      const ev = { tool: toolName, detail: mcpQueryDetail(toolName, toolArgs) }
      recordMcpActivity(ev, actor)
      onMcpQuery?.(ev)
    }
    try {
      const text = await callTool(toolName, toolArgs, ctx, actor)
      return { content: [{ type: 'text', text }] }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return {
        content: [{ type: 'text', text: `error: ${msg}` }],
        isError: true,
      }
    }
  })

  return mcp
}

/** Advertised on /healthz so a client can tell a scoped server from an older one. */
function withTokenScopes<T extends object>(body: T): T & { features: { tokenScopes: true } } {
  return { ...body, features: { tokenScopes: true } }
}

export async function createBrainServer(
  config: BrainConfig,
  opts?: Pick<BrainServerOptions, 'onMcpQuery'>,
): Promise<BrainServer> {
  const resolveVault = (): VaultConfig =>
    config.vaultRoot?.trim()
      ? vaultConfigFromRoot(config.vaultRoot.trim())
      : defaultVaultConfig(config.dataDir)
  const resolveSkillsRoot = (vault: VaultConfig): string =>
    config.skillsRoot?.trim() || join(vault.root, 'skills')

  // Lazy resources — opened at start(), closed at stop().
  // MCP Server + transport are created per /mcp request (stateless SDK rule).
  let http: HttpServer | null = null
  let ctx: ToolContext | null = null
  let vaultOwnership: OwnershipVerdict | null = null
  let reindexing = false
  /**
   * When this process started, re-derived on every read.
   *
   * A fixed `Date.now()` at boot goes wrong the moment the wall clock moves,
   * which on a server is routine: NTP corrects a drifted VM or container clock
   * and every later reading is measured against an instant that has since moved.
   * The live homelab box reported `uptimeSec: -7028` — nearly two negative
   * hours — with nothing in the code reassigning the value.
   *
   * process.uptime() is monotonic, so deriving the start instant from it keeps
   * uptime true across a jump and follows the clock instead of fighting it.
   */
  const startedAt = (): number => Date.now() - Math.round(process.uptime() * 1000)
  const syncIntake = new SyncIntakeTracker({
    peer: config.syncPeer,
    archiveTarget: config.archiveTarget,
  })
  /** Token name + remote host for /healthz lastPeer — never the bearer secret. */
  const peerFrom = (auth: { name?: string }, req: IncomingMessage): string => {
    const name =
      auth.name && auth.name !== 'loopback' ? sanitizePeerLabel(auth.name) : null
    const host = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '') || null
    if (name && host) return `${name}@${host}`
    return name || host || 'unknown'
  }
  const sessions = createSessionStore()
  /**
   * Failed logins per address. Separate from the bearer gate's counter: a
   * password is guessable in a way a 256-bit token is not, so this is the
   * endpoint that actually gets attacked and it gets a tighter budget.
   */
  const loginFails = new Map<string, number[]>()
  let adopted = false

  const distillJob = createDistillJob(() => ({
    enabled: config.distillEnabled !== false,
    model: config.distillModel || DEFAULT_DISTILL_MODEL,
    ollamaUrl: config.ollamaUrl,
    vaultRoot: ctx?.vaultRoot ?? config.vaultRoot ?? join(config.dataDir, 'vault'),
    writable: vaultOwnership?.writable ?? false,
    readOnlyFlag: config.readOnly === true,
  }))

  const distillHealthSnap = () => {
    const s = distillJob.status()
    return {
      enabled: s.enabled,
      runnable: s.runnable,
      phase: s.phase,
      model: s.model,
    }
  }

  const url = `http://${config.host}:${config.port}/mcp`

  return {
    url,
    get adopted() {
      return adopted
    },

    setSkillsRoot(path: string) {
      config.skillsRoot = path
      if (ctx) ctx.skillsRoot = path
    },

    async setVaultRoot(path: string) {
      const next = path.trim()
      if (!next) throw new Error('vault root path is empty')
      const vault = vaultConfigFromRoot(next)

      // Hold writes at the ownership layer while we verify the new root — do
      // not mutate ctx yet, so in-flight tool calls that already closed over
      // the previous ToolContext object keep writing to the old tree.
      const presence = checkVaultPresence(vault.root, config.dataDir)
      if (!presence.ok) throw new Error(presence.message)

      const me = await localWriterIdentity(
        config.dataDir,
        config.instanceLabel ?? config.authoritativeVaultHint ?? hostname(),
      )
      const ownership = await resolveVaultOwnership({
        vaultRoot: vault.root,
        me,
        forceReadOnly: config.readOnly === true,
      })

      config.vaultRoot = next
      vaultOwnership = ownership
      writeStamp(config.dataDir, vault.root, presence.notes || countVaultNotes(vault.root))

      if (ctx) {
        // Replace the context object — do not mutate fields on the previous
        // one. Per-request MCP servers hold the object they were given; an
        // in-flight writer must not suddenly retarget mid-call.
        ctx = {
          ...ctx,
          vaultRoot: vault.root,
          userMdPath: vault.userProfilePath,
          skillsRoot: resolveSkillsRoot(vault),
          readOnly: !ownership.writable,
          authoritativeVaultHint: ownership.owner
            ? describeOwner(ownership.owner)
            : config.authoritativeVaultHint,
          freshness: new VaultFreshness(),
          usage: new UsageSignal(vault.root),
        }
      }

      if (ownership.writable) {
        console.error(
          `[pomnia-core] vault root switched to ${vault.root} — writes ${ownership.reason === 'claimed' ? 'claimed' : 'enabled'} for ${describeOwner(me)}`,
        )
      } else {
        const heldBy = ownership.owner ? describeOwner(ownership.owner) : null
        const why =
          ownership.reason === 'corrupt-marker'
            ? `marker unreadable (${ownership.detail})`
            : ownership.reason === 'read-only-flag'
              ? '--read-only'
              : `held by ${heldBy ?? 'unknown'}`
        console.error(`[pomnia-core] vault root switched to ${vault.root} — READ-ONLY (${why})`)
      }
    },

    setHandshake(opts: { phrase: string; enabled: boolean }) {
      config.handshakePhrase = opts.phrase
      config.handshakeEnabled = opts.enabled
      if (ctx) {
        ctx.handshakePhrase = opts.phrase
        ctx.handshakeEnabled = opts.enabled
      }
    },

    setAutoCheckpoint(enabled: boolean) {
      config.autoCheckpointEnabled = enabled
      if (ctx) ctx.autoCheckpointEnabled = enabled
    },

    setCompactSearch(enabled: boolean) {
      config.compactSearch = enabled
      if (ctx) ctx.compactSearch = enabled
    },

    async start() {
      // Open storage + embedder first so the MCP server refuses connections
      // if either is broken (fail-fast beats accepting requests we can't serve).
      // library.db stays under dataDir (AppData) even when vaultRoot is portable.
      const vault = resolveVault()

      // Before anything creates or claims a directory: was this vault full the
      // last time we looked? An unmounted share is an ordinary empty directory,
      // and every step after this would handle it correctly - create it, claim
      // it, write notes into it - until the real share mounts on top and hides
      // the lot, with no error anywhere.
      const presence = checkVaultPresence(vault.root, config.dataDir)
      if (!presence.ok) throw new Error(presence.message)
      writeStamp(config.dataDir, vault.root, presence.notes || countVaultNotes(vault.root))

      const db = openDb({ dbPath: `${config.dataDir}/vectordb/library.db` })

      // Saved settings win over the unit for the two fields the panel owns.
      // They are the more recent deliberate act; the unit still decides
      // everything structural, which a compromised panel therefore cannot move.
      const saved = await readSettings(config.dataDir)
      if (saved.ollamaUrl) config.ollamaUrl = saved.ollamaUrl
      if (saved.embedModel) config.embedModel = saved.embedModel

      const embedder = embedClientFromConfig(config)
      // Who may write is decided by the vault, not by this process's flags.
      // `--read-only` still pins a replica, but an instance without it no
      // longer gets to assume it owns a corpus another instance is holding.
      const me = await localWriterIdentity(
        config.dataDir,
        config.instanceLabel ?? config.authoritativeVaultHint ?? hostname(),
      )
      const ownership = await resolveVaultOwnership({
        vaultRoot: vault.root,
        me,
        forceReadOnly: config.readOnly === true,
      })
      vaultOwnership = ownership

      ctx = {
        db,
        embedder,
        /*
         * One reranker for the process. The model takes seconds to load and
         * milliseconds to score, so creating it per search would pay the load
         * on every query; creating it here pays it once, lazily, on the first
         * search that wants it.
         *
         * Off by default. It costs ~700 ms a search on the machine it was
         * measured on, which is the right trade for +7.6 points of recall on a
         * desktop and the wrong one for an appliance answering several agents
         * at once — that call belongs to whoever runs the server, not here.
         */
        reranker: rerankEnabled() ? createReranker({ cacheDir: config.dataDir }) : undefined,
        // One tracker for the process; see vaultFreshness.ts. Cheap and always
        // on — it only speaks when a note it served has actually changed.
        freshness: new VaultFreshness(),
        // Records search->save pairs to state/usage-signal.jsonl. Append-only,
        // not yet used for ranking -- see rag/usageSignal.ts.
        usage: new UsageSignal(vault.root),
        vaultRoot: vault.root,
        userMdPath: vault.userProfilePath,
        skillsRoot: resolveSkillsRoot(vault),
        handshakePhrase: config.handshakePhrase,
        handshakeEnabled: config.handshakeEnabled !== false,
        autoCheckpointEnabled: config.autoCheckpointEnabled !== false,
        compactSearch: config.compactSearch !== false,
        readOnly: !ownership.writable,
        // Prefer the marker's own account of who holds the vault over a hint
        // someone typed into a unit file months ago — the hint is what went
        // stale last time and pointed at the wrong machine.
        authoritativeVaultHint: ownership.owner
          ? describeOwner(ownership.owner)
          : config.authoritativeVaultHint,
      }

      if (ownership.writable) {
        console.error(
          ownership.reason === 'claimed'
            ? `[pomnia-core] vault claimed by ${describeOwner(me)} — this instance owns writes`
            : `[pomnia-core] vault owner: ${describeOwner(me)} — writes enabled`,
        )
      } else {
        // Prefer the marker; fall back to --vault-owner so a pinned replica
        // without state/vault-writer.json still names who holds writes.
        const heldBy = ownership.owner
          ? describeOwner(ownership.owner)
          : config.authoritativeVaultHint
        const why =
          ownership.reason === 'read-only-flag'
            ? `--read-only${heldBy ? `; vault held by ${heldBy}` : ''}`
            : ownership.reason === 'corrupt-marker'
              ? `ownership marker unreadable (${ownership.detail}) — refuse writes until an admin claims`
              : `vault held by ${heldBy ?? 'unknown'}`
        console.error(
          `[pomnia-core] READ-ONLY — save_conversation and checkpoint_session will refuse (${why})`,
        )
      }

      const gate = createAuthGate({
        host: config.host,
        tokensFile: config.auth.tokensFile,
        maxFailsPerMinute: config.auth.maxFailsPerMinute,
        trustedProxies: config.auth.trustedProxies,
      })
      const trustedProxies = config.auth.trustedProxies ?? []
      /** MCP JSON-RPC body cap while streaming — never Buffer.concat unbounded (F14). */
      const MAX_MCP_BODY_BYTES = MAX_FILE_BYTES * 2
      if (gate.required) {
        const n = await gate.tokenCount()
        console.error(
          n > 0
            ? `[pomnia-core] bearer auth ON (${n} token(s) from ${config.auth.tokensFile})`
            : `[pomnia-core] bearer auth ON but NO TOKENS in ${config.auth.tokensFile} — every request will be refused`,
        )
      }

      http = createServer((req: IncomingMessage, res: ServerResponse) => {
        const pathOnly = req.url?.split('?')[0] ?? ''
        // Loopback bind alone is not a trust boundary — require a local Host
        // (and Origin when present) before any admin/MCP/sync handler (F01).
        if (isLoopbackHost(config.host)) {
          const boundary = checkLoopbackRequestBoundary(req)
          if (!boundary.ok) {
            res.statusCode = 403
            res.setHeader('content-type', 'application/json')
            res.end(
              JSON.stringify({
                error: 'forbidden',
                reason: boundary.reason,
                hint: 'Host/Origin must target this loopback listener',
              }),
            )
            return
          }
        }
        // Brand icons from pomnia-landing (embedded). Same assets as pomnia.ai.
        if (pathOnly === '/favicon.ico') {
          res.statusCode = 200
          res.setHeader('content-type', 'image/x-icon')
          res.setHeader('cache-control', 'public, max-age=86400')
          res.end(Buffer.from(FAVICON_ICO_B64, 'base64'))
          return
        }
        if (pathOnly === '/icon.png') {
          res.statusCode = 200
          res.setHeader('content-type', 'image/png')
          res.setHeader('cache-control', 'public, max-age=86400')
          res.end(Buffer.from(ICON_PNG_B64, 'base64'))
          return
        }
        if (pathOnly === '/apple-touch-icon.png') {
          res.statusCode = 200
          res.setHeader('content-type', 'image/png')
          res.setHeader('cache-control', 'public, max-age=86400')
          res.end(Buffer.from(APPLE_TOUCH_B64, 'base64'))
          return
        }
        // NetDash legacy Brain tile expected `/stats` with notes/sessions/….
        // Map Pomnia /healthz into that shape so the widget keeps working.
        if (pathOnly === '/stats' || pathOnly === '/stats/') {
          void (async () => {
            const health = await collectHealth({
              db: ctx?.db ?? null,
              embedder: ctx?.embedder ?? null,
              vaultRoot: ctx?.vaultRoot ?? '',
              dataDir: config.dataDir,
              version: BRAIN_CORE_VERSION,
              authRequired: gate.required,
              writable: vaultOwnership?.writable ?? false,
              vaultOwner: vaultOwnership?.owner
                ? describeOwner(vaultOwnership.owner)
                : (ctx?.authoritativeVaultHint ?? null),
              startedAt: startedAt(),
              sync: syncIntake.snapshot(),
              distill: distillHealthSnap(),
            })
            const authed = await gate.peek(req)
            const h = authed ? health : redactHealth(health)
            const files = h.index?.files ?? 0
            const chunks = h.index?.chunks ?? 0
            res.statusCode = h.ok ? 200 : 503
            res.setHeader('content-type', 'application/json')
            res.setHeader('cache-control', 'no-store')
            res.end(
              JSON.stringify({
                // Legacy NetDash Brain fields (mapped):
                notes: files,
                sessions: 0,
                library_docs: files,
                code_files: 0,
                graph_nodes: chunks,
                last_session_at: null,
                activity_7d: [],
                // Pomnia-native (widget can prefer these when present):
                ok: h.ok,
                service: h.service,
                version: h.version,
                status: h.status,
                vaultOwner: h.vaultOwner,
                uptimeSec: h.uptimeSec,
                embed: h.embed,
                index: h.index,
                writable: h.writable,
              }),
            )
          })().catch((e: unknown) => {
            if (!res.headersSent) {
              res.statusCode = 503
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: (e as Error).message }))
            }
          })
          return
        }
        // Public: systemd and Docker probe it before any token exists.
        //
        // It reports whether the server can actually answer, not merely whether
        // it is listening — a Pomnia with no embedding model or an empty index
        // used to answer here exactly like a working one, so every monitor and
        // every client badge showed green over a brain returning nothing.
        //
        // Counts and check reasons are the only things it adds, and none of
        // them is vault content. The status code carries the same verdict, so
        // a probe that reads nothing but the code still gets it right.
        if (pathOnly === '/healthz' || pathOnly === '/healthz/') {
          void (async () => {
            const health = await collectHealth({
              db: ctx?.db ?? null,
              embedder: ctx?.embedder ?? null,
              vaultRoot: ctx?.vaultRoot ?? '',
              dataDir: config.dataDir,
              version: BRAIN_CORE_VERSION,
              authRequired: gate.required,
              writable: vaultOwnership?.writable ?? false,
              // Same fallback the write refusal uses: a pinned replica has no
              // marker of its own, so the operator's hint is all there is, and
              // "read-only, owner unknown" helps nobody.
              vaultOwner: vaultOwnership?.owner
                ? describeOwner(vaultOwnership.owner)
                : (ctx?.authoritativeVaultHint ?? null),
              startedAt: startedAt(),
              sync: syncIntake.snapshot(),
              distill: distillHealthSnap(),
            })
            // The verdict is public — a monitor has to be able to see a broken
            // server. The reasons are not: they name the vault path, the Ollama
            // URL and the model, and the counts say how much is in there.
            const authed = await gate.peek(req)
            res.statusCode = health.ok ? 200 : 503
            res.setHeader('content-type', 'application/json')
            res.setHeader('cache-control', 'no-store')
            res.end(JSON.stringify(withTokenScopes(authed ? health : redactHealth(health))))
          })().catch((e: unknown) => {
            // The health check itself failing is a health answer.
            if (!res.headersSent) {
              res.statusCode = 503
              res.setHeader('content-type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: false,
                  service: 'brain-core',
                  status: 'down',
                  error: (e as Error).message,
                }),
              )
            }
          })
          return
        }
        // Panel shell (login gate + app). Served at `/` so a human opening the
        // host lands on login, not a public status dump. `/admin` stays as the
        // same shell for bookmarks and install.sh copy.
        if (
          pathOnly === '/' ||
          pathOnly === '/index.html' ||
          pathOnly === '/admin' ||
          pathOnly === '/admin/'
        ) {
          const host = req.headers.host ?? `${config.host}:${config.port}`
          const proto = requestIsHttps(req, trustedProxies) ? 'https' : 'http'
          res.statusCode = 200
          res.setHeader('content-type', 'text/html; charset=utf-8')
          res.setHeader(
            'content-security-policy',
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; " +
              "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          )
          // Clickjacking: a panel with a "claim the vault" button must not be
          // frameable, and frame-ancestors above is ignored by older browsers.
          res.setHeader('x-frame-options', 'DENY')
          res.setHeader('referrer-policy', 'no-referrer')
          res.setHeader('x-content-type-options', 'nosniff')
          res.setHeader('cache-control', 'no-store')
          // This handler is not async, and making the whole request path async
          // for one cosmetic field would be a poor trade. A failed read simply
          // falls back to the default look.
          void readSettings(config.dataDir)
            .catch(() => ({}) as Awaited<ReturnType<typeof readSettings>>)
            .then((saved) => {
              res.end(
                renderAdminPage(`${proto}://${host}`, {
                  distillFeature: config.distillEnabled !== false,
                  colorScheme: saved.colorScheme,
                }),
              )
            })
          return
        }
        // Public status page — moved off `/` so the homepage is login.
        // Exact paths only: `/.well-known/*` and `/register` must keep their
        // 404 (see below), and a prefix match would swallow them.
        if (pathOnly === '/status' || pathOnly === '/status/') {
          const host = req.headers.host ?? `${config.host}:${config.port}`
          const proto = requestIsHttps(req, trustedProxies) ? 'https' : 'http'
          void (async () => {
            const health = await collectHealth({
              db: ctx?.db ?? null,
              embedder: ctx?.embedder ?? null,
              vaultRoot: ctx?.vaultRoot ?? '',
              dataDir: config.dataDir,
              version: BRAIN_CORE_VERSION,
              authRequired: gate.required,
              writable: vaultOwnership?.writable ?? false,
              vaultOwner: vaultOwnership?.owner
                ? describeOwner(vaultOwnership.owner)
                : (ctx?.authoritativeVaultHint ?? null),
              startedAt: startedAt(),
              sync: syncIntake.snapshot(),
              distill: distillHealthSnap(),
            })
            // Per-check reasons name paths and models, so they follow the same
            // rule as every other detail: behind the token. The overall verdict
            // does not — a red dot tells an operator to look, and telling
            // nobody that the server is broken helps nobody.
            // peek, not check: a page view is not an auth attempt, and routing
            // it through the counting path would let ordinary visits burn the
            // rate-limit budget and lock the agents out.
            const authed = await gate.peek(req)
            res.statusCode = 200
            res.setHeader('content-type', 'text/html; charset=utf-8')
            // Everything is inline; the CSP says so, so a future edit that
            // reaches for a CDN font breaks visibly instead of phoning out.
            res.setHeader(
              'content-security-policy',
              "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
            )
            res.setHeader('referrer-policy', 'no-referrer')
            res.setHeader('x-content-type-options', 'nosniff')
            res.setHeader('cache-control', 'no-store')
            res.end(
              renderStatusPage({
                version: BRAIN_CORE_VERSION,
                authRequired: gate.required,
                origin: `${proto}://${host}`,
                state: health.status,
                writable: health.writable,
                vaultOwner: health.vaultOwner,
                uptimeSec: health.uptimeSec,
                colorScheme: (await readSettings(config.dataDir)).colorScheme,
                ...(authed
                  ? {
                      ...(health.index ? { index: health.index } : {}),
                      checks: [
                        { name: 'Database', ...health.checks.db },
                        { name: 'Index', ...health.checks.index },
                        { name: 'Vault', ...health.checks.vault },
                        { name: 'Disk / write', ...health.checks.disk },
                        {
                          name:
                            health.embed.backend === 'fastembed'
                              ? 'Embeddings (fastembed)'
                              : 'Embeddings (Ollama)',
                          ...health.checks.ollama,
                        },
                      ],
                    }
                  : {}),
              }),
            )
          })().catch(() => {
            if (!res.headersSent) {
              res.statusCode = 500
              res.end('status page failed')
            }
          })
          return
        }
        // All MCP traffic goes through POST/GET/DELETE on `/mcp`. Anything
        // else gets a 404 — matches Python mcp-proxy behavior + means
        // `/register` / `/.well-known/*` OAuth discovery probes get a proper
        // 404 instead of stalling. See project memory desktop-mcp-remote-fix.
        // Write intake vs read (pull): both are /sync/*, but only writes need
        // admin when this host owns the vault. Manifest + fetch let the other
        // side run planSync locally — same handshake, opposite direction.
        const isSyncWrite =
          pathOnly === '/sync/plan' || pathOnly === '/sync/file' || pathOnly === '/sync/reindex'
        const isSyncRead = pathOnly === '/sync/manifest' || pathOnly === '/sync/fetch'
        const isSync = isSyncWrite || isSyncRead
        // TOR B archive intake — separate from surface /sync/* (no 8 MB cap, no .cvb there).
        const isArchive =
          pathOnly === '/archive/hashes' ||
          pathOnly === '/archive/plan' ||
          pathOnly === '/archive/manifest' ||
          pathOnly.startsWith('/archive/blob/')
        const isAdmin = pathOnly.startsWith('/admin/')
        if (!req.url?.startsWith('/mcp') && !isSync && !isArchive && !isAdmin) {
          res.statusCode = 404
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ error: 'not_found', hint: 'MCP endpoint is at /mcp' }))
          return
        }

        void (async () => {
          // The panel authenticates with a session cookie, so its requests
          // carry no Authorization header and would 401 at the bearer gate.
          // Handled first; the bearer path below still works for scripts and
          // for Pomnia Desktop driving the same API.
          if (isAdmin && (await serveAdminSession(pathOnly, req, res))) return

          // Gate everything under /mcp, activity included — that endpoint
          // echoes the last query text, which is vault content. /sync/* and
          // /archive/* are gated by the same token: they write to the vault.
          // /admin/* needs more than that — an agent token must not be able to
          // repoint the embedder, mint itself credentials, or take the vault.
          const auth = await gate.check(req)
          if (!auth.ok) {
            res.statusCode =
              auth.reason === 'rate_limited' ? 429 : auth.reason === 'forbidden' ? 403 : 401
            res.setHeader('content-type', 'application/json')
            if (auth.reason !== 'forbidden') {
              res.setHeader('www-authenticate', 'Bearer realm="brain-mcp"')
            }
            if (auth.retryAfterSec) res.setHeader('retry-after', String(auth.retryAfterSec))
            res.end(
              JSON.stringify(
                auth.reason === 'forbidden'
                  ? {
                      error: 'forbidden',
                      // The credential is real and the scope is wrong. Lead
                      // with the likeliest cause: `/admin` is the panel URL
                      // people copy from the browser, so an agent config
                      // pointed here is nearly always a mis-pasted base URL,
                      // not a missing role. Mentioning the token first sent
                      // users minting admin tokens they never needed.
                      hint:
                        'agents connect to /mcp — this is the admin surface. If your MCP client is configured with a URL ending in /admin/mcp, drop the /admin. A genuine admin tool needs `brain-core --add-token <name> --role admin` (install.sh and the container image put `brain-core` on PATH).',
                    }
                  : {
                      error: auth.reason === 'rate_limited' ? 'rate_limited' : 'unauthorized',
                      ...(auth.reason === 'expired' ? { reason: 'expired' } : {}),
                      hint:
                        auth.reason === 'expired'
                          ? 'this token has expired'
                          : 'set Authorization: Bearer <token> header',
                    },
              ),
            )
            return
          }

          if (auth.name && auth.name !== 'loopback') {
            // Best-effort "last seen", so the panel can show which clients are
            // still alive. Never allowed to fail a request.
            void touchToken(config.auth.tokensFile, auth.name).catch(() => {})
          }

          // Any valid token may ask what it is. Old servers 404 this path,
          // which is how Mini tells a scoped server from one that only has roles.
          if (pathOnly === '/mcp/whoami' || pathOnly === '/mcp/whoami/') {
            res.statusCode = 200
            res.setHeader('content-type', 'application/json')
            res.setHeader('cache-control', 'no-store')
            res.end(
              JSON.stringify({
                name: auth.name ?? '?',
                role: auth.role ?? 'agent',
                scopes: auth.scopes ?? [],
                expiresAt: auth.expiresAt ?? null,
                features: { tokenScopes: true },
              }),
            )
            return
          }

          const scopeDecision = scopeForRoute({
            path: pathOnly,
            method: req.method ?? 'GET',
            scopes: auth.scopes ?? [],
            vaultWritable: vaultOwnership?.writable ?? false,
          })
          if (!scopeDecision.ok) {
            const who = vaultOwnership?.owner ? describeOwner(vaultOwnership.owner) : 'this instance'
            res.statusCode = 403
            res.setHeader('content-type', 'application/json')
            res.end(
              JSON.stringify(
                scopeDeniedBody(
                  scopeDecision.scope,
                  scopeDecision.legacy,
                  scopeDenialHint(pathOnly, scopeDecision.scope, scopeDecision.legacy, who),
                ),
              ),
            )
            return
          }

          if (isAdmin) {
            // A skill or a prompt is a document, not a settings patch, so the
            // 64 kB default would refuse perfectly ordinary saves.
            const body = await readAdminBody(req, adminBodyLimit(pathOnly)).catch(() => undefined)
            if (body === undefined) {
              sendAdmin(res, { status: 400, body: { error: 'bad_body' } })
              return
            }
            sendAdmin(
              res,
              await handleAdmin(
                { method: req.method ?? 'GET', path: pathOnly, body, actor: auth.name ?? '?' },
                adminDeps(),
              ),
            )
            return
          }

          if (isSync) {
            await serveSync(pathOnly, req, res, auth)
            return
          }

          if (isArchive) {
            await serveArchive(pathOnly, req, res, auth)
            return
          }

          if (pathOnly === '/mcp/activity' || pathOnly === '/mcp/activity/') {
            res.statusCode = 200
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify(getMcpActivitySnapshot()))
            return
          }
          // Agents that have actually connected, as they introduced
          // themselves. Behind the same auth as everything else on /mcp: the
          // names of the tools somebody uses are theirs, not public.
          if (pathOnly === '/mcp/clients' || pathOnly === '/mcp/clients/') {
            res.statusCode = 200
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ clients: seenClients() }))
            return
          }
          if (!ctx) {
            res.statusCode = 503
            res.end('mcp not ready')
            return
          }
          await serveMcp(req, res, auth.name, auth.scopes ?? [])
        })().catch((err: unknown) => {
          console.error('[pomnia-core] request error:', err)
          if (!res.headersSent) {
            res.statusCode = 500
            res.end('internal error')
          }
        })
      })

      /**
       * Rebuild the index in the background. Refuses to stack, so a double
       * click or a sync racing the panel costs nothing.
       */
      function startReindex(): { started: boolean; reason?: string } {
        if (reindexing) return { started: false, reason: 'already running' }
        if (!ctx) return { started: false, reason: 'server not started' }
        reindexing = true
        void (async () => {
          const t0 = Date.now()
          try {
            const stats = await indexDir(ctx!.db, ctx!.embedder, ctx!.vaultRoot)
            console.error(
              `[pomnia-core] reindex: ${stats.files} re-embedded, ${stats.chunks} chunk(s), ` +
                `${stats.skipped} unchanged, ${stats.prunedFiles} pruned in ` +
                `${((Date.now() - t0) / 1000).toFixed(1)}s`,
            )
          } catch (e) {
            console.error(`[pomnia-core] reindex failed: ${(e as Error).message}`)
          } finally {
            reindexing = false
          }
        })()
        return { started: true }
      }

      /**
       * Password login for the panel, and everything that hangs off a session.
       *
       * Returns true when it has answered the request; false means "not mine,
       * fall through to the bearer gate". Both credentials reach the same API
       * on purpose — a browser gets a session, a script keeps its token.
       */
      async function serveAdminSession(
        path: string,
        req: IncomingMessage,
        res: ServerResponse,
      ): Promise<boolean> {
        const isHttps = requestIsHttps(req, trustedProxies)
        const clientKey = (): string => clientAddress(req, trustedProxies)

        if (path === '/admin/login') {
          if (req.method !== 'POST') {
            sendAdmin(res, { status: 405, body: { error: 'method_not_allowed' } })
            return true
          }
          // A password is guessable in a way a 256-bit token is not, so this
          // gets its own, tighter budget rather than sharing the bearer one.
          const key = clientKey()
          const t = Date.now()
          const win = (loginFails.get(key) ?? []).filter((ts) => t - ts < 15 * 60_000)
          if (win.length >= 10) {
            res.setHeader('retry-after', '900')
            sendAdmin(res, {
              status: 429,
              body: { error: 'rate_limited', detail: 'Za dużo prób. Spróbuj za kwadrans.' },
            })
            return true
          }
          // Reserve the attempt before the KDF so parallel guesses cannot all
          // slip under the limit while authenticate is still hashing (F02).
          win.push(t)
          loginFails.set(key, win)

          const body = (await readAdminBody(req).catch(() => null)) as {
            username?: unknown
            password?: unknown
          } | null
          const r = await authenticate(
            config.dataDir,
            String(body?.username ?? ''),
            String(body?.password ?? ''),
          )
          if (!r.ok || r.user.role !== 'admin') {
            console.error(`[pomnia-core] failed panel login from ${key}`)
            // One message for both cases: naming which half was wrong turns a
            // login form into an account enumerator.
            sendAdmin(res, {
              status: 401,
              body: { error: 'bad_credentials', detail: 'Nieprawidłowy login lub hasło.' },
            })
            return true
          }

          loginFails.delete(key)
          const s = sessions.create(r.user.username, r.user.role)
          void touchLogin(config.dataDir, r.user.username).catch(() => {})
          console.error(`[pomnia-core] panel login: ${r.user.username} from ${key}`)
          res.setHeader('set-cookie', sessionCookie(s.id, isHttps))
          // The CSRF token goes in the body, never in a cookie: the whole point
          // is that a cross-site page cannot read it.
          sendAdmin(res, {
            status: 200,
            body: { ok: true, username: r.user.username, role: r.user.role, csrf: s.csrf },
          })
          return true
        }

        const sid = readCookie(req.headers.cookie, SESSION_COOKIE)
        const session = sessions.get(sid)

        if (path === '/admin/logout') {
          sessions.destroy(sid)
          res.setHeader('set-cookie', clearCookie(isHttps))
          sendAdmin(res, { status: 200, body: { ok: true } })
          return true
        }

        if (path === '/admin/me') {
          sendAdmin(
            res,
            session
              ? { status: 200, body: { username: session.username, role: session.role, csrf: session.csrf } }
              : { status: 401, body: { error: 'no_session' } },
          )
          return true
        }

        if (!session) return false // no session — let the bearer gate try

        // SameSite=Strict already stops a cross-site POST in every browser that
        // matters; this covers the same-site-but-untrusted case and costs one
        // header. Reads are exempt: they change nothing.
        const mutating = req.method !== 'GET' && req.method !== 'HEAD'
        if (mutating && !sessions.checkCsrf(session, req.headers[CSRF_HEADER] as string | undefined)) {
          sendAdmin(res, {
            status: 403,
            body: { error: 'csrf', detail: 'Brak lub zły token CSRF — odśwież panel i zaloguj się ponownie.' },
          })
          return true
        }

        const body = await readAdminBody(req, adminBodyLimit(path)).catch(() => undefined)
        if (body === undefined) {
          sendAdmin(res, { status: 400, body: { error: 'bad_body' } })
          return true
        }
        sendAdmin(
          res,
          await handleAdmin(
            { method: req.method ?? 'GET', path, body, actor: session.username },
            adminDeps(),
          ),
        )
        return true
      }

      /** Documents get room; everything else keeps the tight default. */
      function adminBodyLimit(path: string): number {
        // A whole book package is many files at once, so it gets more room than
        // a single-document save.
        if (path === '/admin/skills/create') return 16 * 1024 * 1024
        return (
          path === '/admin/skills/write' ||
          path === '/admin/prompts/write' ||
          path === '/admin/prompts/create'
        )
          ? 2 * 1024 * 1024
          : 64 * 1024
      }

      /**
       * Everything the admin surface is allowed to touch, in one place.
       *
       * A factory rather than an object literal built once: `ctx` and
       * `vaultOwnership` are reassigned at start(), and a captured snapshot
       * would keep answering with the state the server had at boot.
       */
      function adminDeps(): AdminDeps {
        return {
          dataDir: config.dataDir,
          tokensFile: config.auth.tokensFile,
          runtime: {
            get: () => ({
              handshakePhrase: config.handshakePhrase ?? 'OK to Go Go Go',
              handshakeEnabled: config.handshakeEnabled !== false,
              autoCheckpointEnabled: config.autoCheckpointEnabled !== false,
        compactSearch: config.compactSearch !== false,
              instanceLabel: config.instanceLabel ?? hostname(),
            }),
            set(next) {
              if (next.handshakePhrase !== undefined) config.handshakePhrase = next.handshakePhrase
              if (next.handshakeEnabled !== undefined) config.handshakeEnabled = next.handshakeEnabled
              if (next.autoCheckpointEnabled !== undefined) {
                config.autoCheckpointEnabled = next.autoCheckpointEnabled
              }
              if (next.instanceLabel !== undefined) config.instanceLabel = next.instanceLabel
              // ToolContext feeds the tool descriptions agents read, so a change
              // that stops at `config` would look applied and do nothing.
              if (ctx) {
                if (next.handshakePhrase !== undefined) ctx.handshakePhrase = next.handshakePhrase
                if (next.handshakeEnabled !== undefined) ctx.handshakeEnabled = next.handshakeEnabled
                if (next.autoCheckpointEnabled !== undefined) {
                  ctx.autoCheckpointEnabled = next.autoCheckpointEnabled
                }
              }
            },
          },
          dropSessionsFor: (username) => sessions.destroyUser(username),
          // Read through ctx, not a captured value: both roots are reassigned
          // when the vault moves, and a snapshot would keep answering with the
          // directory the server had at boot.
          skillsRoot: () => ctx?.skillsRoot ?? config.skillsRoot ?? '',
          vaultRoot: () => ctx?.vaultRoot ?? config.vaultRoot ?? '',
          async indexAccepted(absPath, text) {
            if (!ctx) return
            await indexFiles(ctx.db, ctx.embedder, [{ path: absPath, text }])
          },
          overview: () =>
            collectOverview({
              db: ctx?.db ?? null,
              vaultRoot: ctx?.vaultRoot ?? '',
              ring: activityRing,
              startedAt: startedAt(),
              version: BRAIN_CORE_VERSION,
            }),
          applyOllama(next) {
            if (next.ollamaUrl) config.ollamaUrl = next.ollamaUrl
            if (next.embedModel) config.embedModel = next.embedModel
            ctx?.embedder.reconfigure(next)
          },
          currentOllama: () => ({ ollamaUrl: config.ollamaUrl, embedModel: config.embedModel }),
          async claimVault() {
            const me = await localWriterIdentity(
              config.dataDir,
              config.instanceLabel ?? hostname(),
            )
            const r = await claimVaultFor({ vaultRoot: ctx!.vaultRoot, me })
            vaultOwnership = { writable: true, reason: 'claimed', owner: r.owner }
            if (ctx) {
              ctx.readOnly = false
              ctx.authoritativeVaultHint = describeOwner(r.owner)
            }
            return {
              previous: r.previous ? describeOwner(r.previous) : null,
              owner: describeOwner(r.owner),
            }
          },
          startReindex: () => startReindex(),
          vaultState: () => {
            const path =
              (ctx?.vaultRoot ?? config.vaultRoot ?? '').trim() ||
              join(config.dataDir, 'vault')
            const loc = resolveVaultLocation(path)
            return {
              writable: vaultOwnership?.writable ?? false,
              // Same fallback /healthz and the write refusal use: a pinned
              // replica has no marker of its own, so the operator's hint is all
              // there is, and showing "—" for the owner helps nobody.
              owner: vaultOwnership?.owner
                ? describeOwner(vaultOwnership.owner)
                : (ctx?.authoritativeVaultHint ?? null),
              readOnlyFlag: config.readOnly === true,
              ...loc,
            }
          },
          health: async () => {
            const h = await collectHealth({
              db: ctx?.db ?? null,
              embedder: ctx?.embedder ?? null,
              vaultRoot: ctx?.vaultRoot ?? '',
              dataDir: config.dataDir,
              version: BRAIN_CORE_VERSION,
              authRequired: gate.required,
              writable: vaultOwnership?.writable ?? false,
              vaultOwner: vaultOwnership?.owner
                ? describeOwner(vaultOwnership.owner)
                : (ctx?.authoritativeVaultHint ?? null),
              startedAt: startedAt(),
              sync: syncIntake.snapshot(),
              distill: distillHealthSnap(),
            })
            // Conflict paths + peer/archive config — admin only, not public /healthz.
            return { ...h, sync: syncIntake.adminSnapshot() }
          },
          distill: {
            status: () => distillJob.status(),
            start(opts) {
              const conversations = Array.isArray(opts.conversations)
                ? opts.conversations
                    .map((c) => parseConversation(c))
                    .filter((c): c is NonNullable<typeof c> => c !== null)
                : undefined
              return distillJob.start({
                dryRun: opts.dryRun === true,
                conversations,
                onWritten: async (paths) => {
                  if (!ctx || paths.length === 0) return
                  const { readFile } = await import('node:fs/promises')
                  const files = []
                  for (const path of paths) {
                    if (/[/\\]_review[/\\]/i.test(path)) continue
                    try {
                      files.push({ path, text: await readFile(path, 'utf8') })
                    } catch {
                      /* skip */
                    }
                  }
                  if (files.length) await indexFiles(ctx.db, ctx.embedder, files)
                },
              })
            },
            cancel: () => distillJob.cancel(),
          },
        }
      }

      /** Read a bounded JSON body. Anything larger is refused, not buffered. */
      async function readJsonBody(req: IncomingMessage, limit: number): Promise<unknown> {
        const chunks: Buffer[] = []
        let total = 0
        for await (const c of req) {
          total += (c as Buffer).length
          if (total > limit) throw new Error(`body exceeds ${limit} bytes`)
          chunks.push(c as Buffer)
        }
        return JSON.parse(Buffer.concat(chunks).toString('utf8'))
      }

      /**
       * Replication intake.
       *
       * The question is who may write, not what shape the target happens to be.
       *
       * This used to refuse every push whenever the vault was writable here.
       * That protected the corpus from a misconfigured peer, and it also made
       * the server useless as the authoritative brain: the desktop authors the
       * notes, and there was no way for it to put them anywhere the server owns.
       * "Push only to a replica" makes authority a property of the *target's*
       * configuration rather than of the caller's credential.
       *
       * The invariant that matters is unchanged — one machine owns the files,
       * recorded in state/vault-writer.json, and that is what stopped the
       * desktop and the Linux brain from silently drifting 99 files apart.
       * What changes is that owning them no longer means refusing everyone. It
       * means refusing everyone who has not been handed an admin token.
       *
       * A replica keeps the lower bar it always had. It holds a copy; a bad
       * push there costs a resync, not the only extant version of a note.
       */
      async function serveSync(
        path: string,
        req: IncomingMessage,
        res: ServerResponse,
        auth: { role?: 'agent' | 'admin'; name?: string },
      ): Promise<void> {
        const json = (code: number, body: unknown): void => {
          res.statusCode = code
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

        // Who may push is decided before this function runs: vault:sync on a
        // vault this process owns, any authenticated token on a replica.
        // The role string is not the check — a Mini token is role agent and
        // still holds vault:sync.
        try {
          if (path === '/sync/manifest') {
            // Compact path+hash+size list. Bodies are hashed one file at a time
            // and discarded — ~2400 notes do not land in memory together.
            const { entries, skipped } = await buildSyncManifest(ctx!.vaultRoot)
            return json(200, { entries, skipped })
          }
          if (path === '/sync/fetch') {
            const body = (await readJsonBody(req, 64 * 1024)) as { path?: string }
            if (!body?.path || typeof body.path !== 'string') {
              return json(400, { error: 'path_required' })
            }
            const got = await readSyncFile({ vaultRoot: ctx!.vaultRoot, path: body.path })
            if (!got.ok) {
              return json(got.reason === 'not-found' ? 404 : 400, got)
            }
            return json(200, {
              path: got.path,
              sha256: got.sha256,
              size: got.size,
              contentBase64: got.content.toString('base64'),
            })
          }
          if (path === '/sync/reindex') {
            // Files a replica has but never indexed are files no agent can
            // find — the sync would report success over an unchanged search.
            if (reindexing) return json(200, { started: false, reason: 'already running' })
            reindexing = true
            void (async () => {
              const t0 = Date.now()
              try {
                const stats = await indexDir(ctx!.db, ctx!.embedder, ctx!.vaultRoot)
                console.error(
                  `[pomnia-core] post-sync reindex: ${stats.files} re-embedded, ` +
                    `${stats.chunks} chunk(s), ${stats.skipped} unchanged, ` +
                    `${stats.prunedFiles} pruned in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
                )
              } catch (e) {
                console.error(`[pomnia-core] post-sync reindex failed: ${(e as Error).message}`)
              } finally {
                reindexing = false
              }
            })()
            return json(202, { started: true })
          }
          if (path === '/sync/plan') {
            const body = (await readJsonBody(req, 32 * 1024 * 1024)) as {
              manifest?: ManifestEntry[]
              reportExtras?: boolean
            }
            if (!Array.isArray(body?.manifest)) return json(400, { error: 'manifest_required' })
            syncIntake.beginSurfaceTransfer(peerFrom(auth, req))
            const plan = await planSync({
              vaultRoot: ctx!.vaultRoot,
              manifest: body.manifest,
              scanDirs: body.reportExtras ? SYNC_DIRS : undefined,
            })
            return json(200, plan)
          }
          // /sync/file
          const body = (await readJsonBody(req, MAX_FILE_BYTES * 2)) as {
            path?: string
            sha256?: string
            contentBase64?: string
          }
          if (!body?.path || !body?.sha256 || typeof body.contentBase64 !== 'string') {
            return json(400, { error: 'path_sha256_content_required' })
          }
          const result = await applyFile({
            vaultRoot: ctx!.vaultRoot,
            path: body.path,
            content: Buffer.from(body.contentBase64, 'base64'),
            sha256: body.sha256,
          })
          if (result.ok) {
            syncIntake.recordSurfaceFile({
              peer: peerFrom(auth, req),
              conflict: result.conflict,
            })
          }
          return json(result.ok ? 200 : 400, result)
        } catch (e) {
          return json(400, { error: 'bad_request', detail: (e as Error).message })
        }
      }

      /**
       * Content-addressed blob archive intake (TOR B1).
       *
       * Not /sync/file: that path is the knowledge surface (8 MB, text only).
       * Archive blobs are large, binary, and verified by sha256(bytes) === name.
       * manifest.cvb is accepted last by client contract — no B2 merge here.
       */
      async function serveArchive(
        path: string,
        req: IncomingMessage,
        res: ServerResponse,
        auth: { role?: 'agent' | 'admin'; name?: string },
      ): Promise<void> {
        const json = (code: number, body: unknown): void => {
          res.statusCode = code
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(body))
        }
        // Archive writes are vault:sync, enforced before this function. A
        // replica (not the owner) still accepts them from any valid token.
        const readRawBody = async (limit: number): Promise<Buffer> => {
          const chunks: Buffer[] = []
          let total = 0
          for await (const c of req) {
            total += (c as Buffer).length
            if (total > limit) throw new Error(`body exceeds ${limit} bytes`)
            chunks.push(c as Buffer)
          }
          return Buffer.concat(chunks)
        }

        try {
          if (path === '/archive/hashes') {
            if (req.method !== 'GET') return json(405, { error: 'method_not_allowed' })
            const hashes = await listBlobHashes(ctx!.vaultRoot)
            return json(200, { hashes, count: hashes.length })
          }

          if (path === '/archive/plan') {
            if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
            const body = (await readJsonBody(req, 32 * 1024 * 1024)) as { hashes?: string[] }
            if (!Array.isArray(body?.hashes)) return json(400, { error: 'hashes_required' })
            const plan = await planArchive({ vaultRoot: ctx!.vaultRoot, hashes: body.hashes })
            return json(200, plan)
          }

          if (path === '/archive/manifest') {
            if (req.method !== 'PUT' && req.method !== 'POST') {
              return json(405, { error: 'method_not_allowed' })
            }
            const content = await readRawBody(MAX_BLOB_BYTES)
            const ctype = String(req.headers['content-type'] ?? '')
            // B2 JSON merge: { manifest, referencedBlobs }. Opaque CVB1 / raw
            // bytes keep the B1 replace path (still durable .prev + fsync).
            if (ctype.includes('application/json') || content[0] === 0x7b /* '{' */) {
              let body: {
                manifest?: MergeableVaultManifest
                referencedBlobs?: string[]
              }
              try {
                body = JSON.parse(content.toString('utf8')) as typeof body
              } catch {
                return json(400, { error: 'bad_json' })
              }
              if (!body?.manifest || !Array.isArray(body.referencedBlobs)) {
                return json(400, {
                  error: 'manifest_and_referencedBlobs_required',
                  hint: 'send { manifest, referencedBlobs } after every referenced blob is on the target',
                })
              }
              const result = await applyMergedManifest({
                vaultRoot: ctx!.vaultRoot,
                incoming: body.manifest,
                referencedBlobs: body.referencedBlobs,
              })
              if (result.ok) syncIntake.recordArchive(peerFrom(auth, req))
              return json(result.ok ? 200 : 400, result)
            }
            const result = await applyArchiveManifest({ vaultRoot: ctx!.vaultRoot, content })
            if (result.ok) syncIntake.recordArchive(peerFrom(auth, req))
            return json(result.ok ? 200 : 400, result)
          }

          if (path.startsWith('/archive/blob/')) {
            if (req.method !== 'POST' && req.method !== 'PUT') {
              return json(405, { error: 'method_not_allowed' })
            }
            const hash = path.slice('/archive/blob/'.length)
            if (!BLOB_HASH_RE.test(hash)) {
              return json(400, {
                ok: false,
                path: `blobs/${hash}.cvb`,
                reason: 'bad-hash',
              })
            }
            const content = await readRawBody(MAX_BLOB_BYTES)
            const result = await applyArchiveBlob({
              vaultRoot: ctx!.vaultRoot,
              hash,
              content,
            })
            if (result.ok) syncIntake.recordArchive(peerFrom(auth, req))
            return json(result.ok ? 200 : 400, result)
          }

          return json(404, { error: 'not_found' })
        } catch (e) {
          return json(400, { error: 'bad_request', detail: (e as Error).message })
        }
      }

      /**
       * Per-request Server + transport (SDK simpleStatelessStreamableHttp).
       * Fresh Server+transport each request avoids header/session reuse bugs
       * ("headers already sent" / "Stateless transport cannot be reused").
       * Extracted from the handler so the auth path can await it.
       */
      async function serveMcp(
        req: IncomingMessage,
        res: ServerResponse,
        actor?: string,
        scopes: readonly TokenScope[] = [],
      ): Promise<void> {
        const mcp = createMcpServer(ctx!, opts?.onMcpQuery, actor)
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        })
        await mcp.connect(transport)

        const cleanup = (): void => {
          void transport.close().catch(() => {})
          void mcp.close().catch(() => {})
        }
        res.on('close', cleanup)

        try {
          // Read the body ourselves so the registry can see who is calling.
          //
          // Every MCP client introduces itself in `initialize` with a name and
          // version. That is the only place the server learns which agents
          // exist, and it is better evidence than a config file: a client that
          // has called is a client that works, whether or not anyone wrote a
          // spec for it. The transport accepts a pre-parsed body precisely so a
          // caller can do this; without it, handleRequest consumes the stream
          // and there is nothing left to look at.
          //
          // A body that will not parse is passed through untouched: rejecting
          // it here would turn a transport-level error into a different, worse
          // one, and the transport's own message is the accurate one.
          let parsedBody: unknown
          if (req.method === 'POST') {
            const declared = Number(req.headers['content-length'])
            // Refuse on the declared length before reading. Destroying the
            // socket halfway through a multi-megabyte upload is what turned
            // this 413 into ECONNRESET for the client — the status never left
            // the server. A missing or lying Content-Length still hits the
            // streaming cap below.
            if (Number.isFinite(declared) && declared > MAX_MCP_BODY_BYTES) {
              refuseOversizedMcp(req, res, MAX_MCP_BODY_BYTES)
              return
            }
            const chunks: Buffer[] = []
            let total = 0
            for await (const c of req) {
              total += (c as Buffer).length
              if (total > MAX_MCP_BODY_BYTES) {
                refuseOversizedMcp(req, res, MAX_MCP_BODY_BYTES)
                return
              }
              chunks.push(c as Buffer)
            }
            const raw = Buffer.concat(chunks).toString('utf8')
            try {
              parsedBody = JSON.parse(raw)
              noteMcpBody(parsedBody)
            } catch {
              parsedBody = undefined
            }
          }
          const tool = toolNameFromMcpBody(parsedBody)
          const writeScope = tool ? mcpToolWriteScope(tool) : null
          if (writeScope && !scopes.includes(writeScope)) {
            cleanup()
            if (!res.headersSent) {
              res.statusCode = 403
              res.setHeader('content-type', 'application/json')
              res.end(
                JSON.stringify(
                  scopeDeniedBody(
                    writeScope,
                    false,
                    scopeDenialHint('/mcp', writeScope, false, 'this instance'),
                  ),
                ),
              )
            }
            return
          }
          await transport.handleRequest(req, res, parsedBody)
        } catch (err) {
          console.error('[pomnia-core] transport error:', err)
          if (!res.headersSent) {
            res.statusCode = 500
            res.end('internal error')
          }
        }
      }

      /**
       * 413, then close. `res.end`'s callback runs after the status is flushed,
       * so the client can read it before the socket goes away.
       */
      function refuseOversizedMcp(req: IncomingMessage, res: ServerResponse, limit: number): void {
        if (res.headersSent || res.writableEnded) {
          req.destroy()
          return
        }
        const payload = JSON.stringify({
          error: 'payload_too_large',
          detail: `MCP body exceeds ${limit} bytes`,
        })
        res.writeHead(413, {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
          connection: 'close',
        })
        // Destroy only after the 413 has left. Destroying the socket in the
        // same turn drops the answer, and the client sees ECONNRESET instead
        // of payload_too_large.
        res.end(payload, () => {
          req.destroy()
        })
      }

      try {
        await new Promise<void>((resolve, reject) => {
          const onErr = (err: NodeJS.ErrnoException): void => {
            http?.off('listening', onListening)
            reject(err)
          }
          const onListening = (): void => {
            http?.off('error', onErr)
            // Say the address out loud. The port can come from a flag, an env
            // var or a default, and when a published port and a listening port
            // disagree the container is simultaneously healthy and unreachable
            // — the log is the only place that difference is visible.
            const a = http?.address()
            const bound = a && typeof a === 'object' ? `${a.address}:${a.port}` : `${config.host}:${config.port}`
            console.error(`[pomnia-core] listening on http://${bound} (MCP /mcp · panel / · status /status)`)
            resolve()
          }
          http?.once('error', onErr)
          http?.once('listening', onListening)
          http?.listen(config.port, config.host)
        })
      } catch (err) {
        const code = err && typeof err === 'object' && 'code' in err ? String((err as NodeJS.ErrnoException).code) : ''
        if (code === 'EADDRINUSE') {
          const verdict = decidePortCollision({
            port: config.port,
            url,
            other: await healthzIdentity(config.host, config.port),
            mine: vaultOwnership?.owner ? describeOwner(vaultOwnership.owner) : null,
          })
          if (verdict.action === 'refuse') throw new Error(verdict.message)
          if (verdict.action === 'adopt') {
            console.warn(verdict.note)
            http?.removeAllListeners()
            http?.close()
            http = null
            adopted = true
            return
          }
        }
        // Bind failed and nothing healthy to adopt — tear down db before rethrow.
        if (ctx?.db) {
          try {
            ctx.db.close()
          } catch {
            /* ignore */
          }
        }
        ctx = null
        http?.removeAllListeners()
        http?.close()
        http = null
        throw err
      }
    },

    async stop() {
      // Order matters: close inbound (http) first so no new requests land while
      // we're tearing down the db. When adopted, we do not own the listener.
      if (http) {
        const srv = http
        http = null
        // Keep-alive / MCP clients can make close() hang forever — drop them.
        const withAll = srv as typeof srv & { closeAllConnections?: () => void }
        try {
          withAll.closeAllConnections?.()
        } catch {
          /* ignore */
        }
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 2_000)
          srv.close(() => {
            clearTimeout(t)
            resolve()
          })
        })
      }
      if (ctx?.db) {
        ctx.db.close()
      }
      ctx = null
      adopted = false
    },
  }
}
