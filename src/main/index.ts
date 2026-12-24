// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { basename, dirname, join } from 'node:path'
import { existsSync, promises as fs } from 'node:fs'
import crypto from 'node:crypto'
import { BrowserWindow, app, dialog, globalShortcut, ipcMain, shell, type WebContents } from 'electron'
import {
  Ollama,
  Vault,
  buildIndex,
  buildSnippet,
  upsertPomniaBrainBrief,
  checkAllClients,
  syncManagedMcpConfigs,
  createMcpToken,
  currentOS,
  defaultOllamaConfig,
  deployFilesystem,
  copyNoteThroughQualityGate,
  deployDistilledToBrain,
  detectAll,
  distillAll,
  exportConversationsToDir,
  getAdapter,
  homeDir,
  hostName,
  isDistillableSource,
  processedIdsAfterDistill,
  loadIndex,
  log,
  noteFilename,
  chunkText,
  parseExportPath,
  classifyImportConversations,
  conversationFingerprint,
  pingBrain,
  probeMcpUrl,
  identifyEngine,
  isWebUrl,
  emptyLedger,
  ledgerPathInVault,
  loadLedgerForVault,
  markProcessedIn,
  ownerProcessed,
  readLedgerFile,
  writeLedgerFile,
  runBackup,
  runDoctor,
  saveIndex,
  searchIndex,
  syncVaultSurface,
  setLogSink,
  initFileLog,
  userName,
  type BackupOptions,
  type ClientId,
  type Conversation,
  type Snapshot,
  type SourceId,
  localizePipelineProgress,
} from '@core/index'
import { shouldWarnVaultNotSynced } from '../core/brain/vaultSyncWarning.js'
import { assessDistillPreflight, formatDistillPreflightBlock } from '../core/brain/distillPreflight.js'
import { hasOllamaModel } from '../core/brain/modelMatch.js'
import { m } from './mainStrings.js'
import { formatBuildIdentity } from '../buildInfo.js'

import { brainCore, killLeftoverBrainHelpers } from './brainCore.js'
import { startMcpActivityPoll, stopMcpActivityPoll, setMcpActivityWindowFocused } from './mcpActivityPoll.js'
import { checkForUpdate, describeUpdate } from './updateCheck.js'
import { buildDataLocationsSnapshot, detectInstallForm } from '@core/dataLocations.js'
import { pushRemoteBehaviour } from '@core/brain/remoteBehaviour.js'
import { acceptRemoteInbox, discardRemoteInbox, listRemoteInbox } from '@core/brain/remoteInbox.js'
import { pushStagedNotes } from '@core/brain/miniIngest.js'
import { estimateSeconds, recordUpload } from '@core/brain/uploadEstimate.js'
import { clearStaging, ingestFiles, stagedCount, stagedStats, stagingRoot } from './miniIngest.js'
import {
  createRemotePrompt,
  createRemoteSkill,
  deleteRemotePrompt,
  deleteRemoteSkill,
  listRemotePrompts,
  listRemoteSkills,
  listRemoteSkillsIn,
  readRemotePrompt,
  readRemoteSkill,
  writeRemotePrompt,
  writeRemoteSkill,
} from './remoteSkills.js'

import { MAIN_FLAVOUR, processIdentity, windowFrameFor } from './flavour.js'
import {
  applyAppMode,
  currentAppMode,
  embeddedBrainAllowed,
  isMiniRuntime,
  migrateAppModeIfNeeded,
  migrateMiniUserDataIfNeeded,
} from './appModeRuntime.js'
import { normalizeAppMode, type AppMode } from './appMode.js'

import { brainBaseUrl, brainClientsUrl, brainMcpUrl } from '@core/brain/brainTarget.js'
import { probeTokenRole } from '@core/brain/tokenRole.js'
import { MINI_TOKEN_SCOPES } from '../../packages/brain-core/src/mcp/scopes.js'
import { adoptSettingsPatch, tokenFor as selectToken, type TokenUse } from './brainTokens.js'
import { DOC_IMPORT_EXTENSIONS, importDocument, isDocImportPath } from './docImport.js'
import { runDocumentOcr } from './docOcr.js'
import { removeLibraryDocumentWithIndex } from './libraryDocRemove.js'
import {
  deleteQuarantineNote,
  deleteQuarantineReviewNotes,
  listQuarantineNotes,
  promoteQuarantineNote,
  readQuarantineNote,
  type QuarantineBucket,
} from './distilledQuarantine.js'
import { indexPendingLibraryDocuments, reconcileLibraryIndexWithBrain, type PendingIndexResult } from './libraryIndex.js'
import {
  applyLoginItemSettings,
  getAppSettings,
  loadAppSettings,
  setAppSettings,
  shouldHideOnClose,
  shouldHideOnMinimize,
  type ColorSchemeSetting,
} from './appSettings.js'
import { destroyTray, initTray, refreshTrayMenu, refreshTrayTooltip } from './tray.js'
import { checkHealthNow, showHealthNotification, startHealthWatch, stopHealthWatch } from './healthWatch.js'
import {
  destroyFloatingMonitor,
  getFloatingWebContents,
  hideFloatingMonitor,
  hideFloatingWhenMainShown,
  isFloatingAlwaysOnTop,
  isFloatingMonitorVisible,
  maybeShowFloatingOnHide,
  openMainOnGuide,
  setFloatingAlwaysOnTop,
  setFloatingMainWindow,
  showFloatingMonitor,
  toggleFloatingMonitor,
} from './floatingMonitor.js'
import { getHandshakePhrase, isHandshakeEnabled } from './handshake.js'
import { syncVaultAgentsHandshake } from './syncVaultAgentsHandshake.js'
import {
  assessVaultHealth,
  persistVaultHealthFingerprint,
  writeLibraryStatsSidecar,
  type VaultHealthReport,
} from './vaultHealth.js'
import {
  destroyProfilePreview,
  hideProfilePreview,
  setProfilePreviewMainWindow,
  showProfilePreview,
} from './profilePreview.js'
import { buildProfilePreview, saveProfileUserMd } from './profilePreviewContent.js'
import {
  assertTrustedIpcSender,
  attachRendererNavigationGuards,
  setIpcMainWebContents,
} from './ipcGuard.js'
import { activity, type ActivityUpdate } from './activity.js'
import {
  getLastActivityReplay,
  initActivityReplayStore,
  loadLastActivityReplay,
} from './activityReplayStore.js'
import { isCursorDbTooLarge } from '@core/adapters/cursor.js'
import { migrateBrainIndexFile, migrateLegacyAppData } from './migrateLegacy.js'
import { ensureBrainForIndexing } from './ensureBrain.js'
import {
  brainCoreDataDir,
  brainVaultDistilledDir,
  brainVaultRoot,
  brainVaultLegacyRoot,
  brainSkillsDir,
  brainSkillsLegacyDir,
  countDistilledNotes,
  countLocalSkills,
  countSkillsSplit,
  setOpenEncryptedVaultPath,
} from './brainPaths.js'
import { ensurePortableSkills } from './ensurePortableSkills.js'
import { ensurePortableKnowledge } from './ensurePortableKnowledge.js'
import {
  cleanupSkillsJunkAt,
  listLocalSkillsAt,
  writeSkillsIndexAt,
  deleteLocalSkillAt,
  readLocalSkillAt,
  writeLocalSkillAt,
} from './skillsScan.js'
import {
  createLocalPrompt,
  deleteLocalPrompt,
  listLocalPromptsAt,
  readLocalPrompt,
  writeLocalPrompt,
} from './promptsScan.js'
import { buildBookSkill, composeBookSkill, type BookSkillProgress } from './bookSkillBuild.js'
import {
  brainProcessFailedMessage,
  missingEmbedModelMessage,
  ollamaUnreachableMessage,
  probeOllama,
  resolveOllamaUrl,
  resolveOllamaTransport,
  getOllamaTransportUrl,
} from './ollamaSettings.js'
import { installStdioEpipeGuard, safeWriteStdout } from '../core/stdioGuard.js'
import { desktopCliOutput, parseDesktopCliAction } from './desktopCli.js'

// Closed stdout/stderr (desktop launcher, systemd, piped shell) must not crash main.
installStdioEpipeGuard()

// `--version` / `--help` are CLI questions. Answer them before the lock, any
// window, or userData — `Pomnia.AppImage --version` must not boot the GUI.
const desktopCliAction = parseDesktopCliAction(process.argv)
if (desktopCliAction) {
  safeWriteStdout(
    desktopCliOutput(desktopCliAction, { name: 'Pomnia', version: app.getVersion() }),
  )
  process.exit(0)
}

function vaultSkillsFields(path: string | null | undefined) {
  if (!path) {
    return { skillsCount: 0, skillsOwnCount: 0, skillsImportedCount: 0 }
  }
  const split = countSkillsSplit(path)
  return {
    skillsCount: split.total,
    skillsOwnCount: split.own,
    skillsImportedCount: split.imported,
  }
}

/** One-shot hygiene after vault open/create: junk cleanup + truthful index.json. */
function refreshPortableSkills(skillsRoot: string): void {
  try {
    cleanupSkillsJunkAt(skillsRoot)
  } catch (err) {
    log.warn('skills junk cleanup failed', err)
  }
  try {
    writeSkillsIndexAt(skillsRoot)
  } catch (err) {
    log.warn('skills index write failed', err)
  }
}

let win: BrowserWindow | null = null
let forceQuit = false
/** True while awaiting brainCore.stop() during quit — prevents before-quit re-entry. */
let quittingCleanup = false

function requestQuit(): void {
  forceQuit = true
  app.quit()
}

/** `?.` on BrowserWindow does not protect against a destroyed window / webContents. */
function canSendToWindow(w: BrowserWindow | null | undefined): w is BrowserWindow {
  return !!w && !w.isDestroyed() && !w.webContents.isDestroyed()
}

/** UI language for anything the main process phrases before sending it out. */
function uiLocale(): 'pl' | 'en' {
  return getAppSettings().uiLocale === 'en' ? 'en' : 'pl'
}

function safeSend(wc: WebContents | null | undefined, channel: string, ...args: unknown[]): void {
  if (!wc || wc.isDestroyed()) return
  try {
    wc.send(channel, ...args)
  } catch {
    // Destroyed mid-send during quit — ignore.
  }
}

function safeSendMain(channel: string, ...args: unknown[]): void {
  if (!canSendToWindow(win)) return
  safeSend(win.webContents, channel, ...args)
}

let vault: Vault | null = null
let vaultPath: string | null = null
let brainRunAbort: AbortController | null = null
let mcpQueryIdleTimer: ReturnType<typeof setTimeout> | null = null

const MCP_QUERY_IDLE_MS = 8_000

function emitMcpQueryActivity(ev: { tool?: string; detail?: string }): void {
  log.info(`mcp-query activity: tool=${ev.tool ?? '?'}${ev.detail ? ` detail=${ev.detail}` : ''}`)
  activity.update({ kind: 'mcp-query', phase: ev.tool, detail: ev.detail ?? ev.tool })
  if (mcpQueryIdleTimer) clearTimeout(mcpQueryIdleTimer)
  mcpQueryIdleTimer = setTimeout(() => {
    activity.idle('mcp-query')
    mcpQueryIdleTimer = null
  }, MCP_QUERY_IDLE_MS)
}

function requireVault(): Vault {
  if (!vault) throw new Error('No vault is open')
  return vault
}

function emitBrainProgress(p: { phase: string; done?: number; total?: number; detail?: string }): void {
  if (p.phase === 'idle') {
    emitBrainProgressClear()
    return
  }
  const kind: ActivityUpdate['kind'] =
    p.phase === 'index' ? 'embed' : p.phase === 'distill' || p.phase === 'collect' || p.phase === 'deploy' ? 'distill' : 'distill'
  activity.update({ kind, phase: p.phase, done: p.done, total: p.total, detail: p.detail })
  const payload = localizePipelineProgress(
    {
      phase: p.phase,
      done: p.done ?? 0,
      total: p.total ?? 0,
      detail: p.detail,
    },
    uiLocale(),
  )
  safeSendMain('brain:progress', payload)
}

function emitBrainProgressClear(): void {
  activity.pipelineIdle()
  safeSendMain('brain:progress', { phase: 'idle', done: 0, total: 0 })
}

function emitDocImportProgress(ev: { phase: string; done: number; total: number; detail?: string }): void {
  const kind: ActivityUpdate['kind'] =
    ev.phase === 'index'
      ? 'indexing'
      : ev.phase === 'brain-start'
        ? 'brain-start'
        : ev.phase === 'encrypt' || ev.phase === 'parse' || ev.phase === 'ocr'
          ? 'doc-import'
          : 'doc-import'
  activity.update({ kind, phase: ev.phase, done: ev.done, total: ev.total, detail: ev.detail })
  safeSendMain('doc:import-progress', localizePipelineProgress(ev, uiLocale()))
}

const brainDir = (): string => join(app.getPath('userData'), 'brain-notes')
const brainIndexFile = (): string => join(brainDir(), '.pomnia-index.json')

/* ── Distill ledger ────────────────────────────────────────────────────────
   Which conversation ids have been through the pipeline. This is what lets
   the UI show an honest backlog ("N chats not distilled yet") instead of
   guessing — and lets "distill backlog" run incrementally. */
/** Pre-vault location. Read once for migration; never written to again. */
const legacyLedgerFile = (): string => join(app.getPath('userData'), 'distill-ledger.json')

/** Current vault's ledger file. Moves with the vault, unlike the legacy path. */
const vaultLedgerFile = (): string => ledgerPathInVault(brainVaultRoot(vaultPath))

interface DistillLedger {
  /** conversation id → ISO timestamp of the run that processed it */
  processed: Record<string, string>
}

/**
 * Cheap read — the file only. Rebuilding from notes costs a scan of every
 * distilled note, so it happens once per vault open in healLedgerForVault().
 */
async function readLedger(): Promise<DistillLedger> {
  const f = await readLedgerFile(vaultLedgerFile())
  return { processed: f ? ownerProcessed(f) : {} }
}

async function markProcessed(ids: string[]): Promise<void> {
  const path = vaultLedgerFile()
  const current = (await readLedgerFile(path)) ?? emptyLedger()
  await writeLedgerFile(path, markProcessedIn(current, ids))
}

/**
 * Bring the vault's ledger up to date on open: migrate the legacy AppData copy
 * if this vault has none, then top it up from `session:` ids in distilled note
 * frontmatter. Losing the ledger now costs a folder scan instead of re-milling
 * every conversation on the local LLM.
 */
async function healLedgerForVault(): Promise<void> {
  try {
    const root = brainVaultRoot(vaultPath)
    const before = await readLedgerFile(ledgerPathInVault(root))
    const { ledger, origin, recovered } = await loadLedgerForVault(root, legacyLedgerFile())
    if (!before || recovered > 0) {
      await writeLedgerFile(ledgerPathInVault(root), ledger)
    }
    const known = Object.keys(ownerProcessed(ledger)).length
    log.info(`distill ledger: ${known} id(s) known · origin=${origin} · recovered=${recovered}`)
    if (origin === 'migrated-from-appdata') {
      sendAppToast({
        kind: 'info',
        title: 'Rejestr destylacji przeniesiony do vaultu',
        detail: m().ledgerTravels(known),
      })
    } else if (origin === 'rebuilt-from-notes' && recovered > 0) {
      sendAppToast({
        kind: 'info',
        title: 'Rejestr destylacji odbudowany z notatek',
        detail: m().ledgerRecovered(recovered),
      })
    }
  } catch (e) {
    log.warn('distill ledger heal failed:', (e as Error).message)
  }
}

function ollamaFor(url?: string, model?: string): Ollama {
  const cfg = defaultOllamaConfig()
  const configured = resolveOllamaUrl(url)
  cfg.baseUrl = getOllamaTransportUrl(configured)
  if (model) cfg.chatModel = model
  return new Ollama(cfg)
}

async function notifyLibraryIndexComplete(flush: PendingIndexResult): Promise<void> {
  if (flush.indexed <= 0 && flush.errors.length === 0) return
  safeSendMain('library:index-complete', flush)
  if (flush.indexed > 0) {
    log.info(`library index flush: ${flush.indexed} doc(s), ${flush.chunks} chunk(s)`)
  }
  for (const err of flush.errors) log.warn('library index:', err)
}

/** Index vault docs marked pendingIndex when embedded brain is already running. */
async function flushPendingLibraryDocs(ollamaUrl?: string): Promise<PendingIndexResult | null> {
  if (!vault || !vaultPath || !brainCore.status().running) return null
  // Repair library.cvb ↔ library.db drift before flushing (data-dir move footgun).
  try {
    await reconcileLibraryIndexWithBrain(vault, vaultPath)
  } catch (err) {
    log.warn(
      'library index consistency check failed:',
      err instanceof Error ? err.message : String(err),
    )
  }
  if (vault.getPendingIndexDocuments().length === 0) return null
  const url = resolveOllamaUrl(ollamaUrl)
  activity.update({ kind: 'indexing', phase: 'index', detail: m().pendingDocs })
  try {
    const flush = await indexPendingLibraryDocuments(vault, vaultPath, {
      ollamaUrl: url,
      skipEnsure: true,
      onProgress: emitDocImportProgress,
    })
    await notifyLibraryIndexComplete(flush)
    return flush
  } finally {
    activity.idle(['indexing', 'doc-import'])
  }
}

async function maybeAutoStartEmbeddedBrain(ollamaUrl?: string): Promise<void> {
  if (!embeddedBrainAllowed()) return
  const url = resolveOllamaUrl(ollamaUrl)
  if (brainCore.status().running) {
    await flushPendingLibraryDocs(url)
    await maybeHygieneReindexAfterVaultChange()
    checkVaultHealthInBackground({ silentOk: true })
    return
  }
  if (brainCore.status().starting) return
  if (!getAppSettings().embeddedBrainAutoStart) {
    checkVaultHealthInBackground({ silentOk: true })
    return
  }
  const ensured = await ensureBrainForIndexing(url, undefined, vaultPath)
  if (!ensured.running) {
    // ensureBrainForIndexing returns a ready sentence ("Ollama niedostępne pod
    // …") and this used to drop it on the floor: with Ollama stopped the brain
    // simply did not start, no toast, no log line, and the health check below
    // runs with silentOk so it says nothing either. The vault opened, MCP was
    // absent, and nothing on screen connected the two.
    //
    // Not starting is only a failure when something was counting on it. With
    // Brain pointed at a server the embedded engine has no job: agents read the
    // remote index, and a local one would fill a database nobody queries.
    // Reporting that as an error puts a red cross on the app doing exactly what
    // it was configured to do — and after enough of those, the red cross that
    // means something gets dismissed along with the rest.
    const remote = (getAppSettings().brainTarget ?? 'embedded') === 'remote'
    log.warn('embedded brain autostart failed:', ensured.error ?? 'unknown')
    sendAppToast({
      kind: remote ? 'info' : 'error',
      title: remote ? m().brainNotNeededTitle : m().brainStartFailedTitle,
      detail: remote
        ? m().brainNotNeededDetail(getAppSettings().brainMcpUrl?.trim() ?? '')
        : m().brainStartFailedDetail(ensured.error ?? '?'),
    })
  }
  if (!ensured.running || !vault || !vaultPath) {
    checkVaultHealthInBackground({ silentOk: true })
    return
  }
  refreshTrayMenu(win, requestQuit)
  await flushPendingLibraryDocs(url)
  await maybeHygieneReindexAfterVaultChange()
  checkVaultHealthInBackground({ silentOk: true })
}

/** Slash-normalize vault roots so AppData vs portable switches compare reliably. */
function normalizeVaultRootKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

type IndexHygieneToast = {
  kind: 'info' | 'success' | 'warn' | 'error'
  title: string
  detail?: string
}

function sendAppToast(t: IndexHygieneToast): void {
  safeSendMain('app:toast', t)
}

/**
 * On every vault open / Brain start: compare vault note counts vs library.db.
 * Surfaces the empty-index footgun (155 vs 32k chunks) without requiring AV exclusions.
 */
async function runVaultHealthCheck(opts?: { silentOk?: boolean }): Promise<VaultHealthReport> {
  let live: { files: number; chunks: number } | null = null
  if (brainCore.status().running) {
    try {
      live = await brainCore.libraryStats()
      writeLibraryStatsSidecar({
        files: live.files,
        chunks: live.chunks,
        vaultRoot: vaultPath ? brainVaultRoot(vaultPath) : undefined,
      })
    } catch (e) {
      log.warn('vault health libraryStats failed:', (e as Error).message)
    }
  }
  const report = assessVaultHealth(vaultPath, live)
  await persistVaultHealthFingerprint(report)
  safeSendMain('vault:health', report)
  if (report.level === 'ok') {
    if (!opts?.silentOk) {
      log.info('vault health ok:', report.detailPl)
    }
    return report
  }
  const kind = report.level === 'critical' ? 'error' : report.level === 'warn' ? 'warn' : 'info'
  sendAppToast({
    kind,
    title: getAppSettings().uiLocale === 'en' ? report.titleEn : report.titlePl,
    detail: getAppSettings().uiLocale === 'en' ? report.detailEn : report.detailPl,
  })
  return report
}

/**
 * Fire-and-forget health check.
 *
 * `silentOk` only ever silenced the healthy case — a warn or critical report
 * always toasts. What did not survive was the check *itself* failing: every
 * caller wrote `void runVaultHealthCheck(...)`, so a throw from the fingerprint
 * write or the assessment became an unhandled rejection and the check simply
 * never reported anything, indefinitely and without a line anywhere.
 */
function checkVaultHealthInBackground(opts?: { silentOk?: boolean }): void {
  runVaultHealthCheck(opts).catch((e: unknown) =>
    log.warn('vault health check failed:', (e as Error).message),
  )
}

/**
 * A remote Brain that stopped existing is invisible from inside Pomnia: the URL
 * is still saved, the target is still 'remote', and nothing on this machine
 * notices. That is what a machine move looks like — say it once per run instead
 * of letting every agent quietly get nothing back.
 *
 * The second half of the same problem is a URL that answers but isn't ours, so
 * the guard checks who replied, not only that somebody did.
 *
 * Reset by `resetRemoteBrainWarning` whenever the user edits the target or URL.
 */
let warnedRemoteBrain = false
let warnedVaultNotSynced = false

function resetRemoteBrainWarning(): void {
  warnedRemoteBrain = false
  warnedVaultNotSynced = false
}

/**
 * Two live vaults, drifting, with nothing saying so.
 *
 * Pointing Brain at a server does not move this machine's vault: the desktop
 * keeps distilling into its own, the agents keep reading the server's, and
 * neither side is wrong on its own. Only the pair is. Left alone it is slow and
 * silent — on one install the local vault sat 78 sessions behind 589 for weeks,
 * discovered by counting files, not by anything the app said.
 *
 * The app already holds both halves of the answer (Brain is remote, replica
 * push is off), so it can say this without asking anything of the network. Once
 * per vault open, not per distillation: a warning that repeats is a warning
 * people learn to dismiss.
 */
function warnIfVaultNotSynced(): void {
  if (warnedVaultNotSynced) return
  const s = getAppSettings()
  if (!shouldWarnVaultNotSynced(s)) return
  const server = s.brainMcpUrl?.trim() ?? ''
  warnedVaultNotSynced = true
  sendAppToast({
    kind: 'warn',
    title: m().vaultNotSyncedTitle,
    detail: m().vaultNotSyncedDetail(server),
  })
}

async function warnIfRemoteBrainUnusable(): Promise<void> {
  if (warnedRemoteBrain) return
  const s = getAppSettings()
  if ((s.brainTarget ?? 'embedded') !== 'remote') return
  const base = s.brainMcpUrl?.trim()
  if (!base) return
  const url = brainMcpUrl(base)
  const root = brainBaseUrl(base)
  // What an agent would send. After adopt that is the minted agent token in
  // the field, not the admin token stored beside it.
  const agent = tokenFor('mcp')
  const probe = await probeMcpUrl(url, agent)
  if (!probe.reachable) {
    warnedRemoteBrain = true
    sendAppToast({
      kind: 'error',
      title: m().remoteUnreachableTitle,
      detail: m().remoteUnreachableDetail(url, probe.error ?? '?'),
    })
    return
  }

  // Answering is not the same as being the right server. A URL saved on an
  // older machine pointed at the legacy Python brain: it replies to `initialize`
  // exactly like brain-core does, so reachability alone would have kept quiet
  // while every agent read a different vault.
  const ping = await pingBrain(root, agent)
  const engine = identifyEngine(ping.data)
  if (engine.compatible) return
  warnedRemoteBrain = true
  sendAppToast({
    kind: 'warn',
    title: m().remoteNotBrainCoreTitle,
    detail: m().remoteNotBrainCoreDetail(root, engine.label),
  })
}

/**
 * After portable vault open: reindex current vault root and prune orphan AppData
 * paths from library.db. Toasts once when a full hygiene pass is needed.
 */
async function maybeHygieneReindexAfterVaultChange(): Promise<void> {
  if (!vaultPath) return
  const root = brainVaultRoot(vaultPath)
  const last = getAppSettings().lastIndexedVaultRoot
  if (last && normalizeVaultRootKey(last) === normalizeVaultRootKey(root)) return

  if (!brainCore.status().running) {
    sendAppToast({
      kind: 'info',
      title: m().fullReindexTitle,
      detail:
        m().fullReindexDetail,
    })
    return
  }
  if (brainCore.status().indexing) return

  activity.update({ kind: 'indexing', phase: 'reindex', detail: 'czyszczenie po zmianie vault…' })
  try {
    const stats = (await brainCore.reindex(root)) as {
      files?: number
      chunks?: number
      prunedFiles?: number
    }
    await setAppSettings({ lastIndexedVaultRoot: root })
    const pruned = stats?.prunedFiles ?? 0
    if (typeof stats?.files === 'number' && typeof stats?.chunks === 'number') {
      writeLibraryStatsSidecar({ files: stats.files, chunks: stats.chunks, vaultRoot: root })
    }
    checkVaultHealthInBackground({ silentOk: true })
    // An index that came back empty is the failure this whole pass exists to
    // prevent — reporting it green is how 1886 notes were once shown as 26.
    const indexedFiles = stats?.files ?? 0
    sendAppToast({
      kind: indexedFiles > 0 ? 'success' : 'warn',
      title: indexedFiles > 0 ? m().reindexMatchedTitle : m().reindexNothingTitle,
      detail: `${m().reindexCounts(indexedFiles, stats?.chunks ?? 0)}${
        pruned ? m().reindexPruned(pruned) : ''
      }`,
    })
  } catch (e) {
    log.warn('vault hygiene reindex failed:', (e as Error).message)
    sendAppToast({
      kind: 'warn',
      title: m().reindexAfterOpenFailedTitle,
      detail: m().reindexFailedDetail((e as Error).message),
    })
  } finally {
    activity.idle('indexing')
  }
}

async function collectLive(sources: SourceId[], limit?: number): Promise<Conversation[]> {
  const os = currentOS()
  const home = homeDir()
  const out: Conversation[] = []
  for (const id of sources) {
    const a = getAdapter(id)
    if (!a?.collectConversations) continue
    const root = a.resolveRoot(os, home)
    if (root) out.push(...(await a.collectConversations(root)))
  }
  return limit && limit > 0 ? out.slice(0, limit) : out
}


/** Window / taskbar icon — same candidates as tray.ts */
function resolveWindowIcon(): string | undefined {
  const candidates = [
    join(process.resourcesPath, 'icon.ico'),
    join(__dirname, '../../resources/icon.ico'),
    join(app.getAppPath(), 'resources', 'icon.ico'),
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return undefined
}

function createWindow(): void {
  // Size follows runtime appMode. A full Desktop pointed at a remote brain
  // stays the wide window; Mini stays the compact client frame.
  const frame = windowFrameFor(isMiniRuntime() ? 'mini' : 'full')
  win = new BrowserWindow({
    width: frame.width,
    height: frame.height,
    minWidth: frame.minWidth,
    minHeight: frame.minHeight,
    show: false,
    frame: process.platform !== 'darwin',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    icon: resolveWindowIcon(),
    backgroundColor: '#060a08',
    trafficLightPosition: process.platform === 'darwin' ? { x: 12, y: 16 } : undefined,
    webPreferences: {
      // electron-vite emits the preload as ESM (index.mjs) — must match exactly,
      // otherwise the bridge never loads and the renderer falls back to its mock.
      // sandbox:false is intentional: ESM preload does not load under sandbox
      // without a separate CJS bridge (F20 — do not enable sandbox:true blindly).
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      sandbox: false
    }
  })

  setIpcMainWebContents(win.webContents)
  attachRendererNavigationGuards(win.webContents, (msg) => log.warn(msg))

  win.on('ready-to-show', () => win?.show())
  win.on('focus', () => setMcpActivityWindowFocused(true))
  win.on('blur', () => setMcpActivityWindowFocused(false))
  win.on('show', () => hideFloatingWhenMainShown())
  win.on('minimize', () => maybeShowFloatingOnHide(!!vault))
  win.on('hide', () => maybeShowFloatingOnHide(!!vault))
  win.on('close', (e) => {
    if (forceQuit || !shouldHideOnClose(brainCore.status().running)) return
    e.preventDefault()
    win?.hide()
    maybeShowFloatingOnHide(!!vault)
  })
  // Pipe renderer console output (incl. uncaught exceptions logged via
  // window.onerror in App.tsx) into the main-process log — otherwise
  // renderer-side errors are invisible outside DevTools.
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) log.warn(`[renderer] ${message} (${sourceId}:${line})`)
  })
  win.webContents.on('did-finish-load', () => {
    win?.webContents
      .executeJavaScript('typeof window.pomnia')
      .then((t) => {
        const bridge = t === 'object' ? 'connected' : `MISSING(${t})`
        log.info('renderer bridge:', bridge)
        // Diagnostic marker (survives GUI stdout being swallowed on Windows).
        fs.writeFile(
          join(app.getPath('userData'), 'launch-check.json'),
          JSON.stringify({ ts: new Date().toISOString(), bridge, version: app.getVersion() }, null, 2)
        ).catch((e: unknown) => log.warn('launch-check marker not written:', (e as Error).message))
      })
      // This probe is how we learn the preload bridge failed to load — the
      // failure it exists to report must not be the one it swallows.
      .catch((e: unknown) => log.warn('renderer bridge check failed:', (e as Error).message))
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    // openExternal hands the string to the OS URI handler, so the scheme decides
    // what actually runs. Every link the app opens is a web page, and the only
    // one built from data we do not author is update.releaseUrl — `html_url`
    // straight out of the GitHub API response. That is a long way from
    // attacker-controlled, and it is also one comparison away from not
    // mattering: anything that is not http(s) is refused rather than launched.
    if (!isWebUrl(url)) {
      log.warn(`refused to open a non-web URL: ${url.slice(0, 120)}`)
      return { action: 'deny' }
    }
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  setLogSink((level, msg) => safeSendMain('log', { level, msg }))

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))

  setFloatingMainWindow(win)
  setProfilePreviewMainWindow(win)
}

/* ── IPC ───────────────────────────────────────────────────────────────── */
/**
 * Bearer for one use. See brainTokens.ts for which server routes are which.
 * Call sites name the use so a vault write cannot silently follow the field.
 */
function tokenFor(use: TokenUse, explicit?: string): string | undefined {
  return selectToken(use, getAppSettings(), explicit)
}

function registerIpc(): void {
  const trustedHandle = (channel: string, listener: (...args: any[]) => any): void => {
    ipcMain.handle(channel, (event, ...args) => {
      assertTrustedIpcSender(event, channel)
      return listener(event, ...args)
    })
  }
  const trustedOn = (channel: string, listener: (...args: any[]) => void): void => {
    ipcMain.on(channel, (event, ...args) => {
      assertTrustedIpcSender(event, channel)
      listener(event, ...args)
    })
  }

  activity.wire(
    (channel, payload) => {
      const send = (wc: WebContents) => {
        if (channel === 'activity:update') safeSend(wc, 'activity:update', payload)
        else safeSend(wc, 'activity:idle')
      }
      if (canSendToWindow(win)) send(win.webContents)
      const floating = getFloatingWebContents()
      if (floating && !floating.isDestroyed()) send(floating)
    },
    () => refreshTrayMenu(win, requestQuit),
  )
  trustedHandle('activity:get', () => activity.get())
  trustedHandle('activity:lastReplay', () => getLastActivityReplay())
  trustedHandle('mcpActivity:watch', (_e, active: boolean) => {
    if (active) startMcpActivityPoll(emitMcpQueryActivity)
    else stopMcpActivityPoll()
    return { ok: true }
  })

  trustedHandle('scan', () => detectAll())

  trustedHandle('vault:status', () => ({
    open: !!vault,
    path: vaultPath ?? undefined,
    name: vault?.getManifest().name,
    snapshots: vault?.getManifest().snapshots.length ?? 0,
    pendingLibraryIndex: vault?.getPendingIndexDocuments().length ?? 0,
    // Only count portable sidecar when vault is open (label: own vs imported).
    ...vaultSkillsFields(vault ? vaultPath : null),
    distilledNotes: vault ? countDistilledNotes(vaultPath) : 0,
    knowledgePath: vault ? brainVaultRoot(vaultPath) : undefined,
  }))

  trustedHandle('skills:list', () => {
    if (!vault || !vaultPath) return { own: [], imported: [], skillsRoot: null }
    const skillsRoot = brainSkillsDir(vaultPath)
    try {
      writeSkillsIndexAt(skillsRoot)
    } catch (e) {
      // The list below still renders from disk, so this is not fatal — but a
      // stale index is what agents read, so the divergence needs a trace.
      log.warn('skills index not written:', (e as Error).message)
    }
    const all = listLocalSkillsAt(skillsRoot)
    return {
      skillsRoot,
      own: all.filter((s) => s.kind === 'own'),
      imported: all.filter((s) => s.kind === 'imported'),
    }
  })

  /*
   * A book becomes one skill. Additive on purpose: import still does exactly
   * what it did, and this is a second thing you can ask of the same file.
   * Goes through trustedHandle like everything else — a new channel that
   * skipped the sender guard would quietly undo it.
   */
  trustedHandle(
    'skills:fromBook',
    async (e: Electron.IpcMainInvokeEvent, filePath: string, category?: string, slug?: string) => {
      if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
      const st = getAppSettings()
      return buildBookSkill({
        filePath: String(filePath ?? ''),
        category: category ? String(category) : undefined,
        slug: slug ? String(slug) : undefined,
        skillsRoot: brainSkillsDir(vaultPath),
        ollamaUrl: st.ollamaUrl,
        onProgress: (p: BookSkillProgress) => e.sender.send('skills:fromBookProgress', p),
      })
    },
  )

  /*
   * Mini's half. It holds no vault, so the same pipeline runs locally and the
   * result is posted to the server — the composing step is shared, so a book
   * yields the same skill whichever app opened it.
   */
  trustedHandle(
    'skills:fromBookRemote',
    async (e: Electron.IpcMainInvokeEvent, filePath: string, category?: string, slug?: string) => {
      const st = getAppSettings()
      const composed = await composeBookSkill({
        filePath: String(filePath ?? ''),
        category: category ? String(category) : undefined,
        slug: slug ? String(slug) : undefined,
        ollamaUrl: st.ollamaUrl,
        onProgress: (p: BookSkillProgress) => e.sender.send('skills:fromBookProgress', p),
      })
      if (!composed.ok) return composed
      e.sender.send('skills:fromBookProgress', { phase: 'writing', total: composed.files.length })
      const r = await createRemoteSkill(
        `cli/${composed.category}/${composed.slug}`,
        composed.files,
        st.brainMcpUrl,
        tokenFor('admin'),
      )
      if ('error' in r) return { ok: false as const, error: `${r.error}: ${r.detail}` }
      return {
        ok: true as const,
        slug: composed.slug,
        path: r.path,
        chapters: composed.files.filter((f) => f.path.startsWith('chapters/')).length,
        warnings: composed.warnings,
      }
    },
  )

  /*
   * The prompt library, the local sibling of skills:list. List, create, read,
   * save and delete — the same set Mini has, so "edit a prompt" means one
   * thing in both builds. Opening the file in the OS editor stays available
   * (skills:reveal) for anyone who wants their own editor.
   */
  trustedHandle('prompts:list', () => {
    if (!vault || !vaultPath) return { prompts: [], promptsRoot: null }
    const root = brainVaultRoot(vaultPath)
    return { promptsRoot: join(root, 'prompts'), prompts: listLocalPromptsAt(root) }
  })

  trustedHandle('prompts:create', async (_e, name: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    const clean = String(name ?? '').trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(clean) || clean.endsWith('.md')) {
      return { ok: false, error: 'bad name' }
    }
    try {
      const path = createLocalPrompt(
        brainVaultRoot(vaultPath),
        clean,
        `---
description: 
---
`,
      )
      return { ok: true, path }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  })

  /*
   * Reading and saving a skill or a prompt in the app.
   *
   * The comment above prompts:list used to say editing means opening the file,
   * "the same way a skill is edited". That was true of the desktop and never
   * true of Mini, which has no vault to open a file from and grew its own
   * editor — so the same act had two different answers depending on which
   * build you happened to be running. These four channels give the desktop the
   * same in-app editor, over its own vault.
   *
   * Saving only, never creating: both writers refuse a target the scan does
   * not already list. Creating stays where it was, behind its own button.
   */
  trustedHandle('skills:read', (_e, filePath: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    return readLocalSkillAt(brainSkillsDir(vaultPath), String(filePath ?? ''))
  })

  trustedHandle('skills:write', (_e, filePath: string, text: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    const r = writeLocalSkillAt(brainSkillsDir(vaultPath), String(filePath ?? ''), String(text ?? ''))
    if (r.ok) {
      // index.json is what agents read. An edited description that never
      // reaches it is the same stale-index lie the scan was written to stop.
      try {
        writeSkillsIndexAt(brainSkillsDir(vaultPath))
      } catch (e) {
        log.warn('skills index not rewritten after edit:', (e as Error).message)
      }
    }
    return r
  })

  trustedHandle('prompts:read', (_e, name: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    return readLocalPrompt(brainVaultRoot(vaultPath), String(name ?? '').trim())
  })

  trustedHandle('prompts:write', (_e, name: string, text: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    return writeLocalPrompt(brainVaultRoot(vaultPath), String(name ?? '').trim(), String(text ?? ''))
  })

  trustedHandle('skills:delete', async (_e, filePath: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    const r = deleteLocalSkillAt(brainSkillsDir(vaultPath), String(filePath ?? ''))
    if (r.ok) {
      // index.json is what agents read; leaving it naming a deleted skill is
      // the same lie the scan was written to stop.
      try {
        writeSkillsIndexAt(brainSkillsDir(vaultPath))
      } catch (e) {
        log.warn('skills index not rewritten after delete:', (e as Error).message)
      }
    }
    return r
  })

  trustedHandle('prompts:delete', async (_e, name: string) => {
    if (!vault || !vaultPath) return { ok: false, error: 'no vault' }
    return deleteLocalPrompt(brainVaultRoot(vaultPath), String(name ?? '').trim())
  })

  trustedHandle('skills:reveal', async (_e, target: string, mode: 'file' | 'folder' = 'file') => {
    if (!target || typeof target !== 'string') return { ok: false, error: 'missing path' }
    if (mode === 'folder') {
      // showItemInFolder selects the file in Explorer; openPath opens the folder itself.
      const err = await shell.openPath(target)
      return { ok: !err, error: err || null }
    }
    const err = await shell.openPath(target)
    return { ok: !err, error: err || null }
  })

  trustedHandle('vault:pickDir', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Select vault folder',
      properties: ['openDirectory', 'createDirectory', 'promptToCreate']
    })
    return r.canceled ? null : r.filePaths[0]
  })

  trustedHandle('pick:file', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Select export archive',
      properties: ['openFile'],
      filters: [{ name: 'Exports', extensions: ['zip', 'json', 'jsonl', 'md', 'txt'] }]
    })
    return r.canceled ? null : r.filePaths[0]
  })

  trustedHandle('pick:docFile', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Select document',
      properties: ['openFile'],
      filters: [{ name: 'Documents', extensions: DOC_IMPORT_EXTENSIONS }]
    })
    return r.canceled ? null : r.filePaths[0]
  })

  trustedHandle('doc:import', async (_e, filePath?: string, ollamaUrl?: string) => {
    const v = requireVault()
    const url = resolveOllamaUrl(ollamaUrl)
    const p =
      filePath ??
      (
        await dialog.showOpenDialog(win!, {
          title: 'Import document',
          properties: ['openFile'],
          filters: [{ name: 'Documents', extensions: DOC_IMPORT_EXTENSIONS }]
        })
      ).filePaths[0]
    if (!p) return null
    if (!isDocImportPath(p)) {
      throw new Error(`Unsupported document format: ${p}`)
    }
    try {
      return await importDocument(v, vaultPath!, p, emitDocImportProgress, url)
    } finally {
      activity.idle(['doc-import', 'indexing', 'brain-start'])
    }
  })

  trustedHandle('doc:list', () => {
    const v = requireVault()
    return v.getLibraryManifest().documents.map((d) => ({
      id: d.id,
      originalName: d.originalName,
      format: d.format,
      pages: d.pages,
      importedAt: d.importedAt,
      pendingIndex: !!d.pendingIndex,
      indexedAt: d.indexedAt ?? null,
      sourceBytes: d.sourceBytes,
      extractedBytes: d.extractedBytes,
    }))
  })

  trustedHandle('doc:remove', async (_e, docId: string) => {
    const v = requireVault()
    if (!docId || typeof docId !== 'string') throw new Error('docId required')
    return removeLibraryDocumentWithIndex(v, vaultPath!, docId)
  })

  trustedHandle('doc:ocr', async (_e, docId: string, ollamaUrl?: string) => {
    const v = requireVault()
    const url = resolveOllamaUrl(ollamaUrl)
    try {
      return await runDocumentOcr(v, vaultPath!, docId, emitDocImportProgress, url)
    } finally {
      activity.idle(['doc-import', 'indexing', 'brain-start'])
    }
  })

  trustedHandle('vault:create', async (_e, path: string, name: string, pass: string) => {
    vault = await Vault.create(path, name, pass)
    vaultPath = path
    setOpenEncryptedVaultPath(path)
    const skillsRoot = await ensurePortableSkills(path)
    refreshPortableSkills(skillsRoot)
    const knowledgeRoot = await ensurePortableKnowledge(path)
    brainCore.setSkillsRoot(skillsRoot)
    brainCore.setVaultRoot(knowledgeRoot)
    void maybeAutoStartEmbeddedBrain()
    void warnIfRemoteBrainUnusable()
    warnIfVaultNotSynced()
    void healLedgerForVault()
    // When autostart is off, still prompt for one-shot index hygiene.
    if (!getAppSettings().embeddedBrainAutoStart) void maybeHygieneReindexAfterVaultChange()
    return {
      open: true,
      path,
      name,
      snapshots: 0,
      pendingLibraryIndex: 0,
      ...vaultSkillsFields(path),
      distilledNotes: countDistilledNotes(path),
      knowledgePath: knowledgeRoot,
    }
  })

  trustedHandle('vault:open', async (_e, path: string, pass: string) => {
    vault = await Vault.open(path, pass)
    vaultPath = path
    setOpenEncryptedVaultPath(path)
    const skillsRoot = await ensurePortableSkills(path)
    refreshPortableSkills(skillsRoot)
    const knowledgeRoot = await ensurePortableKnowledge(path)
    brainCore.setSkillsRoot(skillsRoot)
    brainCore.setVaultRoot(knowledgeRoot)
    const m = vault.getManifest()
    const pendingLibraryIndex = vault.getPendingIndexDocuments().length
    void maybeAutoStartEmbeddedBrain()
    void warnIfRemoteBrainUnusable()
    warnIfVaultNotSynced()
    void healLedgerForVault()
    if (!getAppSettings().embeddedBrainAutoStart) void maybeHygieneReindexAfterVaultChange()
    return {
      open: true,
      path,
      name: m.name,
      snapshots: m.snapshots.length,
      pendingLibraryIndex,
      ...vaultSkillsFields(path),
      distilledNotes: countDistilledNotes(path),
      knowledgePath: knowledgeRoot,
    }
  })

  trustedHandle('vault:lock', () => {
    // Zero the derived key before dropping the reference (F13).
    if (vault) vault.lock()
    vault = null
    vaultPath = null
    // Stop using portable path; keep AppData backup intact (no wipe).
    setOpenEncryptedVaultPath(null)
    if (brainCore.status().running) {
      brainCore.setVaultRoot(brainVaultLegacyRoot())
      brainCore.setSkillsRoot(brainSkillsLegacyDir())
    }
  })

  trustedHandle('snapshots:list', () => requireVault().getManifest().snapshots)

  trustedHandle('backup', async (_e, sources: SourceId[], note?: string) => {
    const opts: BackupOptions = { sources, note }
    return runBackup(requireVault(), opts, (p) => safeSendMain('backup:progress', p))
  })

  trustedHandle('verify', () => requireVault().verify())


  // Aggregate conversations across every snapshot (dedup by id, newest wins). No GPU.
  trustedHandle('vault:conversations', async () => {
    const v = requireVault()
    const seen = new Map<string, { id: string; source: string; title: string; messages: number; updatedAt?: string; project?: string; snapshotId: string }>()
    for (const s of v.getManifest().snapshots) {
      const p = await v.getSnapshotPayload(s.id).catch(() => null)
      if (!p) continue
      for (const c of p.conversations) {
        const meta = { id: c.id, source: c.source, title: c.title, messages: c.messages.length, updatedAt: c.updatedAt || c.createdAt, project: c.project, snapshotId: s.id }
        const prev = seen.get(c.id)
        if (!prev || (meta.updatedAt || '') > (prev.updatedAt || '')) seen.set(c.id, meta)
      }
    }
    return [...seen.values()].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  })

  trustedHandle('vault:conversation', async (_e, snapshotId: string, id: string) => {
    const p = await requireVault().getSnapshotPayload(snapshotId)
    return p.conversations.find((c) => c.id === id) ?? null
  })

  // Plain substring full-text search across all captured conversations. No GPU.
  trustedHandle('vault:searchText', async (_e, query: string) => {
    const v = requireVault()
    const q = query.toLowerCase().trim()
    if (!q) return []
    const hits: { snapshotId: string; id: string; source: string; title: string; snippet: string; matches: number }[] = []
    const seen = new Set<string>()
    for (const s of v.getManifest().snapshots) {
      const p = await v.getSnapshotPayload(s.id).catch(() => null)
      if (!p) continue
      for (const c of p.conversations) {
        if (seen.has(c.id)) continue
        let matches = 0
        let snippet = ''
        for (const m of c.messages) {
          const idx = m.text.toLowerCase().indexOf(q)
          if (idx >= 0) {
            matches++
            if (!snippet) snippet = m.text.slice(Math.max(0, idx - 40), idx + 90).replace(/\s+/g, ' ')
          }
        }
        if (matches || c.title.toLowerCase().includes(q)) {
          seen.add(c.id)
          hits.push({ snapshotId: s.id, id: c.id, source: c.source, title: c.title, snippet: snippet || c.title, matches })
        }
      }
    }
    return hits.sort((a, b) => b.matches - a.matches).slice(0, 60)
  })

  trustedHandle('brain:export', async (_e, id: string, outDir: string) => {
    const { conversations } = await requireVault().getSnapshotPayload(id)
    const files = await exportConversationsToDir(conversations, outDir)
    return { count: files.length, dir: outDir }
  })

  // Import an export archive (Claude.ai/ChatGPT/Gemini/Grok/…) → seal its
  // conversations into the open vault as snapshot(s), one per detected source.
  // Dedup by id + content fingerprint: unknown → added, same id different content → updated.
  // Two-step: import:preview (parse only) → user confirms → import:toVault (seal).
  async function buildImportFingerprints() {
    const v = requireVault()
    const existingFingerprints = new Map<string, string>()
    for (const s of v.getManifest().snapshots) {
      const payload = await v.getSnapshotPayload(s.id).catch(() => null)
      if (!payload) continue
      for (const c of payload.conversations) {
        existingFingerprints.set(c.id, conversationFingerprint(c))
      }
    }
    return existingFingerprints
  }

  trustedHandle('import:preview', async (_e, p: string) => {
    requireVault()
    const { conversations } = await parseExportPath(p)
    const existingFingerprints = await buildImportFingerprints()
    const { added, updated, skipped } = classifyImportConversations(conversations, existingFingerprints)
    const sourceCounts = new Map<string, number>()
    let messageCount = 0
    for (const c of conversations) {
      sourceCounts.set(c.source, (sourceCounts.get(c.source) ?? 0) + 1)
      messageCount += c.messages.length
    }
    const sources = [...sourceCounts.entries()].map(([source, count]) => ({ source, count }))
    return {
      path: p,
      fileName: basename(p),
      conversationCount: conversations.length,
      messageCount,
      sources,
      titles: conversations.slice(0, 5).map((c) => c.title || '(untitled)'),
      hasGeneric: conversations.some((c) => c.source === 'generic'),
      added,
      updated,
      skipped,
    }
  })

  trustedHandle('import:toVault', async (_e, p: string) => {
    const v = requireVault()
    const { conversations } = await parseExportPath(p)
    if (!conversations.length) {
      return { sealed: 0, added: 0, updated: 0, skipped: 0, sources: [] as { source: string; count: number }[] }
    }

    const existingFingerprints = await buildImportFingerprints()
    const { toWrite, added, updated, skipped } = classifyImportConversations(
      conversations,
      existingFingerprints,
    )
    const sealed = added + updated
    if (!toWrite.length) {
      return { sealed: 0, added: 0, updated: 0, skipped, sources: [] as { source: string; count: number }[] }
    }

    const labels: Record<string, string> = {
      'claude-ai': 'Claude.ai',
      chatgpt: 'ChatGPT',
      grok: 'Grok',
      gemini: 'Gemini',
      generic: 'Imported'
    }
    const groups = new Map<string, Conversation[]>()
    for (const c of toWrite) {
      const arr = groups.get(c.source) ?? []
      arr.push(c)
      groups.set(c.source, arr)
    }
    const origin = { host: hostName(), user: userName(), home: homeDir() }
    const sources: { source: string; count: number }[] = []
    for (const [src, convs] of groups) {
      const meta: Snapshot = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        source: { id: src as SourceId, label: labels[src] ?? src, strategy: 'structured', root: p, os: currentOS() },
        note: `imported from ${basename(p)}`,
        origin,
        stats: { conversations: 0, messages: 0, files: 0, bytes: 0 }
      }
      await v.addSnapshot(meta, convs, [])
      sources.push({ source: src, count: convs.length })
    }
    return { sealed, added, updated, skipped, sources }
  })

  trustedHandle('reveal:installDir', async () => {
    // Packaged: …/Programs/Pomnia/Pomnia.exe — optional last-resort AV path browse.
    const dir = app.isPackaged ? dirname(process.execPath) : app.getAppPath()
    const err = await shell.openPath(dir)
    return { ok: !err, path: dir, error: err || null }
  })

  // ── Brain pipeline (host-side distill + pre-index → deploy) ──
  trustedHandle('brain:status', async (_e, url?: string) => {
    const { configured } = await resolveOllamaTransport(url)
    const o = ollamaFor(url)
    const reachable = await o.reachable()
    const models = reachable ? (await o.listModels()).map((m) => m.name) : []
    return { reachable, baseUrl: configured, chatModel: o.cfg.chatModel, embedModel: o.cfg.embedModel, models }
  })

  // One pull at a time — Ollama serializes downloads anyway, and a single
  // AbortController keeps cancel semantics trivial.
  let pullAbort: AbortController | null = null
  trustedHandle('ollama:pull', async (_e, model: string, url?: string) => {
    if (pullAbort) throw new Error('another pull is already running')
    await resolveOllamaTransport(url)
    const o = ollamaFor(url)
    pullAbort = new AbortController()
    try {
      await o.pull(
        model,
        (p) => safeSendMain('ollama:pull:progress', { model, ...p }),
        pullAbort.signal
      )
      safeSendMain('ollama:pull:progress', { model, status: 'success' })
      return { ok: true }
    } finally {
      pullAbort = null
    }
  })
  trustedHandle('ollama:pullCancel', () => {
    pullAbort?.abort()
    return { ok: true }
  })

  trustedHandle(
    'brain:run',
    async (
      _e,
      opts: {
        sources: SourceId[]
        limit?: number
        model?: string
        ollamaUrl?: string
        importPath?: string
        pendingOnly?: boolean
        /** After distill, push notes to remote Brain (KVM/homelab) and reindex. */
        autoDeploy?: boolean
        deployUrl?: string
        /** Optional SMB/NFS path to brain vault/distilled (preferred over HTTP). */
        deployTarget?: string
        reindex?: boolean
        /** Bearer token for remote Brain dashboard API (reindex). */
        deployToken?: string
        /**
         * Remote Brain embeds on the server. Missing `nomic-embed-text` on this
         * Ollama must not refuse distill or build a local index that nobody reads.
         */
        requireEmbed?: boolean
      }
    ) => {
      brainRunAbort?.abort()
      brainRunAbort = new AbortController()
      const signal = brainRunAbort.signal
      let triggerFinale = false
      try {
        const { configured } = await resolveOllamaTransport(opts.ollamaUrl)
        const o = ollamaFor(opts.ollamaUrl, opts.model)
        const reachable = await o.reachable()
        const installedModels = reachable ? (await o.listModels()).map((m) => m.name) : []
        const chatModel = opts.model || o.cfg.chatModel
        const preflight = assessDistillPreflight({
          reachable,
          models: installedModels,
          distillModel: chatModel,
          embedModel: o.cfg.embedModel,
          requireEmbed: opts.requireEmbed !== false,
          ollamaUrl: configured,
        })
        // Refuse before any conversation is marked processed. A missing model
        // used to fail every chat and then lock the backlog.
        if (!preflight.ok) throw new Error(formatDistillPreflightBlock(preflight))
        const embedPresent = hasOllamaModel(installedModels, o.cfg.embedModel)
        let convs = opts.importPath
          ? (await parseExportPath(opts.importPath)).conversations.slice(0, opts.limit || undefined)
          : await collectLive(opts.sources, opts.limit)
        // Default pending-only: omitting the flag must not silently re-distill everything.
        // Pass pendingOnly: false only for an intentional full re-grind.
        if (opts.pendingOnly !== false) {
          const l = await readLedger()
          convs = convs.filter((c) => !l.processed[c.id])
        }
        if (convs.length === 0) {
          return {
            notesDir: brainDir(),
            notes: 0,
            stubs: 0,
            garbage: 0,
            skipped: 0,
            failed: 0,
            chunks: 0,
            dim: 0,
            deployed: 0,
            deployMethod: 'none' as const,
            reindexed: false,
            emptyBacklog: true,
          }
        }
        activity.update({ kind: 'distill', phase: 'distill', done: 0, total: convs.length })
        const { notes, skipped, failed } = await distillAll(
          convs,
          o,
          opts.model,
          emitBrainProgress,
          { signal }
        )
        if (signal.aborted) throw new Error('Distill cancelled')
        const dir = brainDir()
        // Staging copy for UI / legacy local index (userData/brain-notes).
        await deployFilesystem(notes, dir)
        // Canonical vault for embedded MCP: portable vault/distilled when open.
        const vaultDistilled = brainVaultDistilledDir()
        await deployFilesystem(notes, vaultDistilled)
        const okNotes = notes.filter((n) => n.quality === 'ok')
        // library.db is SoT: when embedded brain will index new notes, skip
        // host buildIndex (localIndex JSON) — that was a dual full embed.
        const brainWillIndex = brainCore.status().running && opts.reindex !== false
        let idxChunks = 0
        let idxDim = 0
        // Remote distill can run against an Ollama that only has the chat model
        // (the server embeds with fastembed). Skip the local pre-index then.
        if (!brainWillIndex && embedPresent) {
          const idx = await buildIndex(
            okNotes.map((n) => ({ source: n.source, notePath: n.sessionId, text: n.markdown })),
            o,
            (done, total) => emitBrainProgress({ phase: 'index', done, total })
          )
          await saveIndex(idx, brainIndexFile())
          idxChunks = idx.entries.length
          idxDim = idx.dim
        } else if (brainWillIndex) {
          idxChunks = okNotes.reduce((n, note) => n + chunkText(note.markdown).length, 0)
          idxDim = 768
        }
        // Quality only chooses the note basket — never whether the ledger locks.
        // One attempt: stub/garbage/failed must not re-enter the pending queue.
        await markProcessed(processedIdsAfterDistill(convs, notes, failed))

        // Local vault deploy is always done above; report it so embedded UX matches remote.
        let deployed = okNotes.length
        let deployMethod: 'filesystem' | 'http' | 'none' = okNotes.length > 0 ? 'filesystem' : 'none'
        let reindexed = false

        // Index only new distilled notes into library.db (not full vault + not localIndex).
        if (brainWillIndex) {
          activity.update({ kind: 'indexing', phase: 'reindex', done: 0, total: 1, detail: 'po destylacji…' })
          try {
            const root = brainVaultRoot()
            const newPaths = okNotes.map((n) => join(vaultDistilled, noteFilename(n)))
            if (newPaths.length > 0) {
              const stats = (await brainCore.indexFiles(newPaths)) as { prunedFiles?: number }
              if (stats?.prunedFiles) {
                log.info(`indexFiles after distill: pruned ${stats.prunedFiles} dead path(s)`)
              }
            }
            reindexed = true
            await setAppSettings({ lastIndexedVaultRoot: root })
          } catch (e) {
            log.warn('embedded indexFiles after distill failed:', (e as Error).message)
          }
        }

        if (opts.autoDeploy && opts.deployUrl && okNotes.length > 0) {
          emitBrainProgress({
            phase: 'deploy',
            done: 0,
            total: 1,
            detail: 'pushing notes to remote Brain…'
          })
          const dep = await deployDistilledToBrain({
            notesDir: dir,
            filesystemTarget: opts.deployTarget,
          })
          deployed = dep.copied
          deployMethod = dep.method
          emitBrainProgress({
            phase: 'deploy',
            done: 1,
            total: 1,
            // No HTTP fallback any more: without a mounted folder there is
            // nowhere to copy to, and saying 'enable the save-note API' would
            // point at a route brain-core does not serve.
            detail: dep.method === 'none'
              ? 'deploy skipped — no deploy folder set'
              : `${dep.copied} note(s) copied to the deploy folder`
          })
        }

        // Notes are in the vault by now, so the replica is out of date. Fire
        // and forget: replication must never hold up the pipeline's result,
        // and its own outcome is recorded regardless.
        if (okNotes.length > 0) void autoReplicate('distillation')

        triggerFinale = true
        return {
          notesDir: dir,
          notes: okNotes.length,
          stubs: notes.filter((n) => n.quality === 'stub').length,
          garbage: notes.filter((n) => n.quality === 'garbage').length,
          skipped,
          failed: failed.length,
          chunks: idxChunks,
          dim: idxDim,
          deployed,
          deployMethod,
          reindexed
        }
      } finally {
        brainRunAbort = null
        if (triggerFinale) activity.pipelineFinale()
        else emitBrainProgressClear()
      }
    }
  )

  trustedHandle('brain:runCancel', () => {
    brainRunAbort?.abort()
    return { ok: true }
  })

  // ── Embedded brain-core (fork lifecycle) ──
  brainCore.onEvent = (e) => {
    safeSendMain('brainCore:event', e)
    if (e.type === 'reindex-progress' || e.type === 'index-progress') {
      activity.update({
        kind: 'indexing',
        phase: e.type === 'reindex-progress' ? 'reindex' : 'index',
        done: e.done,
        total: e.total,
        detail: e.file,
      })
    }
    if (e.type === 'mcp-query') {
      emitMcpQueryActivity({ tool: e.tool, detail: e.detail })
    }
    if (e.type === 'ready' || e.type === 'exited') {
      activity.idle(['brain-start', 'indexing', 'doc-import'])
      refreshTrayMenu(win, requestQuit)
    }
  }
  /**
   * Push this machine's vault to a replica.
   *
   * Until now "the server has a copy" meant a tar somebody ran once, which
   * started rotting with the next saved conversation and never said so.
   */
  /** What the panel shows about replication: where, whether automatic, and how it went. */
  trustedHandle('vault:replicaState', () => {
    const s = getAppSettings()
    return {
      url: s.replicaUrl ?? '',
      hasToken: !!s.replicaToken?.trim(),
      autoSync: s.replicaAutoSync === true,
      last: s.lastReplication ?? null,
    }
  })

  trustedHandle(
    'vault:replicaConfig',
    async (_e, patch: { url?: string; token?: string; autoSync?: boolean }) => {
      const next: Parameters<typeof setAppSettings>[0] = {}
      if (patch.url !== undefined) {
        const url = patch.url.trim()
        // Same shape the sync itself accepts, checked before it is stored:
        // saving a bad address means the first failure arrives at 3am after a
        // distillation, not now while someone is looking.
        if (url && !/^https?:\/\//i.test(url)) {
          throw new Error(m().replicaUrlScheme)
        }
        next.replicaUrl = url
      }
      if (patch.token !== undefined) next.replicaToken = patch.token.trim()
      if (patch.autoSync !== undefined) next.replicaAutoSync = patch.autoSync === true
      await setAppSettings(next)
      const s = getAppSettings()
      return { url: s.replicaUrl ?? '', hasToken: !!s.replicaToken?.trim(), autoSync: s.replicaAutoSync === true }
    },
  )

  trustedHandle('vault:syncToReplica', async (_e, target: string, token?: string) => {
    if (!vaultPath) throw new Error(m().vaultNotOpen)
    const url = (target ?? '').trim()
    if (!url) throw new Error(m().replicaNoTarget)
    // Writes need an admin token. The renderer only holds the field, and after
    // adopt that field is the minted agent token: it can read the manifest and
    // the push fails with `write_needs_admin`. The admin token stays in main.
    // Prefer it. The field (and the explicit argument, which is that field) is
    // the fallback when no separate admin token has been stored yet.
    //
    // A revoked legacy replica still wins until it is cleared — that is the
    // button on this panel. Clearing it is what lets a fresh paste in the
    // field through. Raising the field to admin so the push works would put
    // that admin token into every MCP client config.
    const auth = tokenFor('vault-write', token)
    const root = brainVaultRoot(vaultPath)
    activity.update({ kind: 'indexing', phase: 'reindex', detail: m().replicaComparing })
    try {
      const r = await syncVaultSurface({
        vaultRoot: root,
        target: url,
        token: auth,
        // What this machine and this peer last agreed each file was. Kept in
        // app data rather than the vault: it describes an agreement between
        // two machines, not memory, and syncing it would be circular.
        basePath: join(app.getPath('userData'), 'sync-base.json'),
        onProgress: (done, total, path) =>
          activity.update({
            kind: 'indexing',
            phase: 'reindex',
            detail: m().replicaSending(done, total, basename(path)),
          }),
      })
      const uploaded = r.push.uploaded
      const downloaded = r.pull.downloaded
      const unchanged = r.push.unchanged + r.pull.unchanged
      const failed = [...r.push.failed, ...r.pull.failed]
      const conflicts = [...r.push.conflicts, ...r.pull.conflicts]
      const bytes = r.push.bytesUploaded + r.pull.bytesDownloaded
      const toast =
        failed.length > 0
          ? {
              kind: 'warn' as const,
              title: m().replicaPartialTitle(uploaded + downloaded, failed.length),
              detail: failed
                .slice(0, 3)
                .map((f) => `${basename(f.path)}: ${f.reason}`)
                .join(' · '),
            }
          : uploaded + downloaded === 0
            ? {
                kind: 'info' as const,
                title: m().replicaUpToDateTitle,
                detail: m().replicaUpToDateDetail(unchanged),
              }
            : {
                kind: 'success' as const,
                title: m().replicaSyncedTitle(uploaded + downloaded),
                detail:
                  `${unchanged} unchanged · ${bytes > 0 ? `${(bytes / 1024).toFixed(0)} kB` : '0 kB'}` +
                  (r.pull.extraLocal.length || r.push.extraOnReplica.length
                    ? m().replicaExtraSuffix(r.pull.extraLocal.length + r.push.extraOnReplica.length)
                    : '') +
                  (conflicts.length ? ` · ${conflicts.length} conflict(s) kept` : ''),
              }
      sendAppToast(toast)
      if (failed.length) log.warn('vault sync failures:', failed.slice(0, 10))
      if (conflicts.length) log.warn('vault sync conflicts:', conflicts.slice(0, 10))
      if (r.push.skipped.length || r.pull.skipped.length) {
        log.warn('vault sync skipped:', [...r.push.skipped, ...r.pull.skipped].slice(0, 10))
      }
      return { ...r.push, pull: r.pull, downloaded, conflicts }
    } finally {
      activity.idle('indexing')
    }
  })

  /**
   * Mirror the vault to the configured replica after new notes land.
   *
   * Only when asked for, and never silently: the outcome is written to settings
   * whether it worked or not, because an auto-sync that fails quietly is worse
   * than none — it leaves you believing the server is current. Toasts only on
   * failure; a working sync after every distillation would be noise.
   */
  async function autoReplicate(reason: string): Promise<void> {
    const s = getAppSettings()
    const target = s.replicaUrl?.trim()
    if (!s.replicaAutoSync || !target || !vaultPath) return

    try {
      const r = await syncVaultSurface({
        vaultRoot: brainVaultRoot(vaultPath),
        target,
        token: tokenFor('vault-write'),
      })
      const failed = [...r.push.failed, ...r.pull.failed]
      const uploaded = r.push.uploaded + r.pull.downloaded
      const unchanged = r.push.unchanged + r.pull.unchanged
      await setAppSettings({
        lastReplication: {
          at: new Date().toISOString(),
          ok: failed.length === 0,
          uploaded,
          unchanged,
          failed: failed.length,
          ...(failed.length ? { error: failed[0].reason } : {}),
        },
      })
      log.info(
        `auto-replication after ${reason}: push ${r.push.uploaded}, pull ${r.pull.downloaded}, ` +
          `${failed.length} failed`,
      )
      if (failed.length) {
        sendAppToast({
          kind: 'warn',
          title: m().replicaAutoFailedTitle(failed.length),
          detail: m().replicaAutoFailedDetail(uploaded, failed[0].reason),
        })
      }
    } catch (e) {
      // The server being off is the ordinary case, not an emergency — but it
      // must still be recorded, or the next glance at "last replication" shows
      // a stale success and reads as current.
      await setAppSettings({
        lastReplication: {
          at: new Date().toISOString(),
          ok: false,
          uploaded: 0,
          unchanged: 0,
          failed: 0,
          error: (e as Error).message,
        },
      })
      log.warn(`auto-replication after ${reason} failed:`, (e as Error).message)
      sendAppToast({
        kind: 'warn',
        title: m().replicaOfflineTitle,
        detail: m().replicaOfflineDetail((e as Error).message),
      })
    }
  }

  /**
   * Version and update state, on demand.
   *
   * The startup check only ever produced a toast when a newer build existed —
   * so on the overwhelmingly common day, when you are current, the feature was
   * invisible and there was no way to tell it from a feature that does not
   * work. "Up to date, checked just now" is the answer people are looking for,
   * and it has to be askable.
   */
  trustedHandle('app:updateCheck', async () => {
    const current = app.getVersion()
    const r = await describeUpdate(current)
    if (r.state === 'unreachable') log.warn('manual update check failed:', r.detail)
    return { current, checkedAt: new Date().toISOString(), ...r }
  })

  /** Live vault + XDG/AppData paths for Settings honesty (Linux self-hosted). */
  trustedHandle('app:openUserData', async () => {
    const dir = app.getPath('userData')
    await fs.mkdir(dir, { recursive: true })
    await shell.openPath(dir)
    return dir
  })

  trustedHandle('app:openBrainData', async () => {
    const dir = brainCoreDataDir()
    await fs.mkdir(dir, { recursive: true })
    await shell.openPath(dir)
    return dir
  })

  /**
   * Where vault / Brain data actually live on this machine.
   * Linux must not inherit Windows AppData copy — XDG + ~/Vault honesty.
   */
  trustedHandle('app:dataLocations', () =>
    buildDataLocationsSnapshot({
      userDataDir: app.getPath('userData'),
      vaultPath,
      platform: currentOS(),
      installForm: app.isPackaged ? detectInstallForm() : 'dev',
    }),
  )

  trustedHandle('brainCore:status', () => brainCore.status())
  // Read-only /healthz. connect:status also pings, then rewrites MCP configs —
  // the dashboard must not do that on a timer just to read a version.
  trustedHandle('brain:healthz', async (_e, url?: string) => {
    const fromCore = brainCore.status().url
    const base = (typeof url === 'string' && url.trim()) || fromCore || 'http://127.0.0.1:7862'
    return pingBrain(base)
  })
  trustedHandle('brainCore:start', async (_e, ollamaUrl?: string) => {
    if (!embeddedBrainAllowed()) throw new Error(m().brainMiniNoEmbedded)
    const { configured, transport } = await resolveOllamaTransport(ollamaUrl)
    activity.update({ kind: 'brain-start', phase: 'start', detail: m().checkingOllama })
    const probe = await probeOllama(configured)
    if (!probe.ok) throw new Error(ollamaUnreachableMessage(probe))
    // Reachable is not the same as usable. Start anyway — agents still get the
    // skills tools — but say it out loud instead of looking healthy while every
    // search comes back empty.
    const missingEmbed = missingEmbedModelMessage(probe.models)
    if (missingEmbed) {
      sendAppToast({ kind: 'error', title: m().brainNoEmbedTitle, detail: missingEmbed })
    }
    activity.update({ kind: 'brain-start', phase: 'start', detail: 'uruchamiam…' })
    try {
      await brainCore.start({
        dataDir: brainCoreDataDir(),
        ollamaUrl: probe.transport ?? transport,
        skillsRoot: brainSkillsDir(vaultPath),
        vaultRoot: brainVaultRoot(vaultPath),
        handshakePhrase: getHandshakePhrase(),
        handshakeEnabled: isHandshakeEnabled(),
        autoCheckpointEnabled: getAppSettings().autoCheckpointEnabled !== false,
      })
      await setAppSettings({ embeddedBrainAutoStart: true, ollamaUrl: configured })
      await flushPendingLibraryDocs(configured)
      void maybeHygieneReindexAfterVaultChange()
      checkVaultHealthInBackground()
      refreshTrayMenu(win, requestQuit)
      return brainCore.status()
    } catch (err) {
      throw new Error(brainProcessFailedMessage(err))
    } finally {
      activity.idle(['brain-start', 'doc-import', 'indexing'])
    }
  })
  trustedHandle('brainCore:stop', async () => {
    activity.idle(['indexing', 'brain-start', 'doc-import'])
    const s = await brainCore.stop()
    await setAppSettings({ embeddedBrainAutoStart: false })
    refreshTrayMenu(win, requestQuit)
    return s
  })
  trustedHandle('brainCore:reindex', async () => {
    activity.update({ kind: 'indexing', phase: 'reindex' })
    try {
      const root = brainVaultRoot()
      const stats = (await brainCore.reindex(root)) as { files?: number; chunks?: number }
      await setAppSettings({ lastIndexedVaultRoot: root })
      if (typeof stats?.files === 'number' && typeof stats?.chunks === 'number') {
        writeLibraryStatsSidecar({ files: stats.files, chunks: stats.chunks, vaultRoot: root })
      }
      // Also rebuild encrypted library docs missing from library.db (not covered by indexDir).
      const flush = await flushPendingLibraryDocs()
      checkVaultHealthInBackground({ silentOk: true })
      return { stats, libraryFlush: flush }
    } finally {
      activity.idle('indexing')
    }
  })
  trustedHandle('brainCore:cancelIndex', () => {
    // The awaiting reindex settles on the child's own 'reindex aborted' reply,
    // so there is nothing to unwind here.
    brainCore.cancelIndexing()
    return brainCore.status()
  })
  trustedHandle('vault:health', async () => runVaultHealthCheck({ silentOk: true }))
  trustedHandle('doctor:run', async (_e, opts?: { distillModel?: string; ollamaUrl?: string }) => {
    const settings = getAppSettings()
    const brainTarget = settings.brainTarget ?? 'embedded'
    const remoteUrl = settings.brainMcpUrl?.trim()
    const brainUrl =
      brainTarget === 'remote' && remoteUrl
        ? remoteUrl.replace(/\/+$/, '')
        : 'http://127.0.0.1:7862'
    // Remote search does not need local Ollama. If the user never set a URL,
    // prefer the same host as Master MCP on :11434 so Distill can hit server GPU.
    let ollamaUrl = opts?.ollamaUrl || settings.ollamaUrl
    if (brainTarget === 'remote' && !ollamaUrl && remoteUrl) {
      try {
        const u = new URL(remoteUrl)
        u.port = '11434'
        u.pathname = ''
        u.search = ''
        u.hash = ''
        ollamaUrl = u.toString().replace(/\/$/, '')
      } catch {
        ollamaUrl = remoteUrl.replace(/:\d+(\/.*)?$/, ':11434')
      }
    }
    const { configured, transport } = await resolveOllamaTransport(ollamaUrl)
    return runDoctor({
      vaultPath: vaultPath ?? settings.lastIndexedVaultRoot,
      vaultOpen: !!vault,
      userDataDir: app.getPath('userData'),
      ollamaUrl: configured,
      ollamaTransportUrl: transport,
      distillModel: opts?.distillModel,
      brainUrl,
      brainTarget,
    })
  })
  trustedHandle('app:settings', () => getAppSettings())
  trustedHandle('app:modeState', () => ({
    mode: currentAppMode(),
    needsPicker: currentAppMode() === null,
  }))
  trustedHandle('app:setMode', async (_e, mode: unknown, relaunch = false) => {
    const next = normalizeAppMode(mode)
    if (!next) throw new Error('invalid appMode')
    const prev = currentAppMode()
    await applyAppMode(next)
    if (next === 'mini' && (brainCore.status().running || brainCore.status().starting)) {
      await brainCore.stop()
      await setAppSettings({ embeddedBrainAutoStart: false })
    }
    if (win && !win.isDestroyed()) {
      const frame = windowFrameFor(next)
      win.setMinimumSize(frame.minWidth, frame.minHeight)
      win.setSize(frame.width, frame.height)
    }
    refreshTrayMenu(win, requestQuit)
    if (relaunch && prev && prev !== next) {
      app.relaunch()
      app.exit(0)
    }
    return { mode: next, needsPicker: false }
  })
  trustedHandle('app:version', () => ({
    version: app.getVersion(),
    identity: formatBuildIdentity(),
  }))
  trustedHandle('app:openLogs', async () => {
    const dir = join(app.getPath('userData'), 'logs')
    await fs.mkdir(dir, { recursive: true })
    await shell.openPath(dir)
    return dir
  })
  trustedHandle(
    'app:settings:set',
    async (
      _e,
      patch: {
        minimizeToTray?: boolean
        closeToTray?: boolean
        ollamaUrl?: string
        brainMcpUrl?: string
        brainDeployUrl?: string
        brainTarget?: 'embedded' | 'remote'
        connectToken?: string
        embeddedBrainAutoStart?: boolean
        onboarded?: boolean
        floatingMonitorOnMinimize?: boolean
        openAtLogin?: boolean
        colorScheme?: ColorSchemeSetting
        uiLocale?: 'pl' | 'en'
        handshakePhrase?: string
        handshakeEnabled?: boolean
        autoCheckpointEnabled?: boolean
        appMode?: AppMode
      },
    ) => {
      const next = await setAppSettings(patch)
      // Editing where the brain lives makes the earlier verdict stale.
      if (patch.brainMcpUrl !== undefined || patch.brainTarget !== undefined) {
        resetRemoteBrainWarning()
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'colorScheme')) {
        const scheme = next.colorScheme ?? 'mint'
        for (const w of BrowserWindow.getAllWindows()) {
          if (canSendToWindow(w)) w.webContents.send('app:color-scheme', scheme)
        }
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'uiLocale')) {
        const locale = next.uiLocale ?? 'pl'
        for (const w of BrowserWindow.getAllWindows()) {
          if (canSendToWindow(w)) w.webContents.send('app:ui-locale', locale)
        }
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'handshakePhrase') || Object.prototype.hasOwnProperty.call(patch, 'handshakeEnabled')) {
        const phrase = getHandshakePhrase()
        const enabled = isHandshakeEnabled()
        for (const w of BrowserWindow.getAllWindows()) {
          if (canSendToWindow(w)) w.webContents.send('handshake:phrase', { phrase, enabled })
        }
        brainCore.setHandshake({ phrase, enabled })
        void syncVaultAgentsHandshake(vaultPath)
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'autoCheckpointEnabled')) {
        brainCore.setAutoCheckpoint(next.autoCheckpointEnabled !== false)
      }

      // Both settings above are server behaviour, not app preferences:
      // brain-core injects the phrase into every tool description an agent
      // reads, and refuses checkpoint_session when auto-checkpoint is off.
      // The two calls above configure the brain-core this app started itself,
      // which does nothing when the brain runs elsewhere -- so on a remote
      // target both toggles were decoration, writing a local file the
      // answering side never read. The server has accepted these over
      // PUT /admin/behaviour all along; nobody was calling it.
      const touchedBehaviour =
        Object.prototype.hasOwnProperty.call(patch, 'handshakePhrase') ||
        Object.prototype.hasOwnProperty.call(patch, 'handshakeEnabled') ||
        Object.prototype.hasOwnProperty.call(patch, 'autoCheckpointEnabled')
      // Mini is always remote whatever the stored target says. Reading the
      // stored value here is the same defect that froze the address field:
      // Mini inherits 'embedded', so every Brain-mode toggle it offered was
      // saved locally and never reached the server that acts on it.
      if (touchedBehaviour && (isMiniRuntime() || next.brainTarget === 'remote')) {
        void pushRemoteBehaviour({
          brainUrl: next.brainMcpUrl,
          adminToken: tokenFor('admin'),
          next: {
            handshakePhrase: next.handshakePhrase,
            handshakeEnabled: next.handshakeEnabled,
            autoCheckpointEnabled: next.autoCheckpointEnabled,
          },
        }).then((r) => {
          if (r.ok) {
            log.info(
              'pushed agent behaviour to remote brain:',
              Object.keys(r.applied).join(', ') || '(nothing)',
            )
          } else {
            // Said out loud rather than swallowed: a toggle that did not reach
            // the server is a toggle that did nothing.
            log.warn(`agent behaviour not applied on the remote brain (${r.reason}): ${r.detail}`)
          }
        })
      }
      return next
    },
  )

  trustedHandle('floating-monitor:hide', () => {
    hideFloatingMonitor()
    return { visible: false }
  })
  trustedHandle('floating-monitor:open-main', () => {
    openMainOnGuide()
    return { ok: true }
  })
  trustedHandle('floating-monitor:get-always-on-top', () => ({
    alwaysOnTop: isFloatingAlwaysOnTop(),
  }))
  trustedHandle('floating-monitor:set-always-on-top', async (_e, on: boolean) => {
    const alwaysOnTop = await setFloatingAlwaysOnTop(!!on)
    return { alwaysOnTop }
  })

  trustedHandle('profile-preview:hide', () => {
    hideProfilePreview()
    refreshTrayMenu(win, requestQuit)
    return { visible: false }
  })
  trustedHandle('profile-preview:load', async (e) => {
    return buildProfilePreview({
      brainIndexFile: brainIndexFile(),
      onProgress: (phase, pct) => {
        try {
          if (!e.sender.isDestroyed()) {
            e.sender.send('profile-preview:progress', { phase, pct })
          }
        } catch {
          /* ignore */
        }
      },
    })
  })
  trustedHandle('profile-preview:save', async (_e, content: unknown) => {
    const text = typeof content === 'string' ? content : ''
    const result = await saveProfileUserMd(text)
    const en = getAppSettings().uiLocale === 'en'
    if (result.ok) {
      sendAppToast({
        kind: 'success',
        title: en ? 'Profile saved' : 'Profil zapisany',
        detail: en ? `USER.md · ${result.chars} chars` : `USER.md · ${result.chars} znaków`,
      })
    } else if (result.error === 'vault_locked') {
      sendAppToast({
        kind: 'error',
        title: en ? 'Could not save profile' : 'Nie zapisano profilu',
        detail: en ? 'Vault locked — unlock first.' : 'Sejf zablokowany — odblokuj vault.',
      })
    } else if (result.error === 'too_long') {
      sendAppToast({
        kind: 'error',
        title: en ? 'Profile too long' : 'Profil za długi',
        detail: en
          ? `Max ${result.maxChars ?? 2200} characters (now ${result.detail}).`
          : `Maks. ${result.maxChars ?? 2200} znaków (teraz ${result.detail}).`,
      })
    } else {
      sendAppToast({
        kind: 'error',
        title: en ? 'Could not save profile' : 'Nie zapisano profilu',
        detail: result.detail || (en ? 'USER.md write failed' : 'Błąd zapisu USER.md'),
      })
    }
    return result
  })

  app.on('before-quit', (e) => {
    if (quittingCleanup) return
    e.preventDefault()
    quittingCleanup = true
    forceQuit = true
    // Detach before stop — child exit still fires onEvent with type 'exited'.
    brainCore.onEvent = null
    destroyFloatingMonitor()
    destroyProfilePreview()
    destroyTray()
    stopHealthWatch()
    // Hard deadline: never leave a half-quit main that still owns Pomnia.exe
    // (NSIS "cannot be closed" / zombie :7862). brainCore.stop() itself caps at ~7s.
    const hardDeadline = setTimeout(() => {
      log.warn('quit: brainCore.stop exceeded deadline — app.exit(0)')
      app.exit(0)
    }, 8_000)
    void brainCore
      .stop()
      .catch((err) => log.warn('brainCore stop on quit:', (err as Error).message))
      .finally(() => {
        clearTimeout(hardDeadline)
        killLeftoverBrainHelpers(true)
        app.quit()
      })
  })

  // Honest pipeline state: how many chats exist in the tools right now vs how
  // many the ledger has seen. Reads live sources, so it reflects deletions too.
  trustedHandle('brain:state', async () => {
    const os = currentOS()
    const home = homeDir()
    const l = await readLedger()
    const perSource: {
      source: SourceId
      label: string
      total: number
      pending: number | null
      uncountableHint?: string
    }[] = []
    for (const s of await detectAll()) {
      const a = getAdapter(s.id)
      if (!s.installed || !a?.collectConversations || !isDistillableSource(s.id)) continue
      const root = a.resolveRoot(os, home)
      if (!root) continue
      if (s.id === 'cursor' && (await isCursorDbTooLarge(root))) {
        // Large state.vscdb skips sql.js, but agent-transcripts still yield real IDs.
        // Never report pending=total without checking the ledger — that freezes the counter.
        const convs = await a.collectConversations(root)
        if (convs.length > 0) {
          const pending = convs.filter((c) => !l.processed[c.id]).length
          perSource.push({ source: s.id, label: s.label, total: convs.length, pending })
        } else {
          const total = s.conversations ?? 0
          perSource.push({
            source: s.id,
            label: s.label,
            total,
            pending: null,
            uncountableHint: 'cursor-db-too-large',
          })
        }
        continue
      }
      const convs = await a.collectConversations(root)
      const pending = convs.filter((c) => !l.processed[c.id]).length
      perSource.push({ source: s.id, label: s.label, total: convs.length, pending })
    }
    let total = 0
    let pending = 0
    let distilled = 0
    let pendingPartial = false
    for (const p of perSource) {
      total += p.total
      if (p.pending == null) {
        pendingPartial = true
      } else {
        pending += p.pending
        distilled += p.total - p.pending
      }
    }
    const stamps = Object.values(l.processed).sort()
    return {
      total,
      distilled,
      pending,
      pendingPartial,
      perSource,
      lastRun: stamps.at(-1) ?? null,
    }
  })

  trustedHandle('distilled:quarantineList', async () => {
    requireVault()
    return listQuarantineNotes()
  })
  trustedHandle('distilled:quarantineRead', async (_e, bucket: QuarantineBucket, name: string) => {
    requireVault()
    return { content: await readQuarantineNote(bucket, name) }
  })
  trustedHandle('distilled:quarantinePromote', async (_e, bucket: QuarantineBucket, name: string) => {
    requireVault()
    return promoteQuarantineNote(bucket, name)
  })
  trustedHandle('distilled:quarantineDelete', async (_e, bucket: QuarantineBucket, name: string) => {
    requireVault()
    return deleteQuarantineNote(bucket, name)
  })
  trustedHandle('distilled:quarantineDeleteReview', async (_e, names: string[]) => {
    requireVault()
    if (!Array.isArray(names)) throw new Error('names required')
    return deleteQuarantineReviewNotes(names)
  })

  trustedHandle('brain:search', async (_e, query: string, url?: string) => {
    await resolveOllamaTransport(url)
    const idx = await loadIndex(brainIndexFile())
    return searchIndex(idx, query, ollamaFor(url), 8)
  })

  trustedHandle(
    'brain:deploy',
    async (
      _e,
      opts: { to: 'filesystem' | 'dashboard'; target?: string; url?: string; reindex?: boolean; token?: string; sources?: SourceId[] }
    ) => {
      let detail = ''
      // Sub-steps here fail independently of the whole call. Collecting them lets
      // the caller colour the toast honestly — this used to render green while
      // `detail` literally read "embedded reindex failed: …".
      const problems: string[] = []
      if (opts.to === 'filesystem') {
        if (!opts.target) throw new Error('target dir required')
        await fs.mkdir(opts.target, { recursive: true })
        const files = (await fs.readdir(brainDir())).filter((f) => f.endsWith('.md'))
        // Quality gate: never dump stub/garbage/weak into the searchable root.
        for (const f of files) {
          await copyNoteThroughQualityGate(join(brainDir(), f), opts.target)
        }
        const vaultDistilled = brainVaultDistilledDir()
        await fs.mkdir(vaultDistilled, { recursive: true })
        for (const f of files) {
          await copyNoteThroughQualityGate(join(brainDir(), f), vaultDistilled)
        }
        detail = `Copied ${files.length} notes → ${opts.target} (+ vault/distilled, quality-gated)`
        if (opts.reindex !== false && brainCore.status().running) {
          try {
            const root = brainVaultRoot()
            await brainCore.reindex(root)
            await setAppSettings({ lastIndexedVaultRoot: root })
            detail += ' · embedded reindex ok'
          } catch (e) {
            const msg = `embedded reindex failed: ${(e as Error).message}`
            detail += ` · ${msg}`
            problems.push(msg)
          }
        }
      } else {
        // The dashboard target is gone. It posted to /api/vault/save-note,
        // /api/vault/save-chat and /api/library/reindex on the retired Python
        // hub's own port — all three answer 404 on brain-core, verified
        // against the live server. Notes reach a remote brain through vault
        // replication, which is what actually runs every day.
        throw new Error('deploy target "dashboard" was removed; use filesystem or vault replication')
      }
      return { detail, ok: problems.length === 0, problems }
    }
  )

  // ── Connect to Brain (live probe + rewrite Pomnia-managed MCP block) ──
  trustedHandle('connect:status', async (_e, brainUrl?: string, token?: string, target?: 'embedded' | 'remote') => {
    const saved = getAppSettings()
    // Mini is always remote. Reading the stored target here is the same defect
    // as the frozen address field, and this is its worst home: Mini would take
    // the inherited 'embedded', aim at 127.0.0.1:7862 and rewrite the Pomnia
    // block in up to six client configs. The probe below has been catching it —
    // nothing answers that port under Mini — but on a machine also running the
    // full Desktop something does, and then every agent would be quietly
    // repointed at Desktop's private brain instead of the server.
    const resolvedTarget = isMiniRuntime() ? 'remote' : (target ?? saved.brainTarget ?? 'embedded')
    const url =
      brainUrl?.trim() ||
      (resolvedTarget === 'embedded'
        ? 'http://127.0.0.1:7862'
        : saved.brainMcpUrl?.trim() || '')
    if (url && (resolvedTarget === 'embedded' || resolvedTarget === 'remote')) {
      try {
        // Ask the endpoint whether it is there before writing it into every
        // client's config.
        //
        // This one call rewrites the Pomnia block in up to six files at once,
        // so an unverified URL is not one broken client — it is every agent on
        // the machine, all failing the same way, with the failure only visible
        // the next time each one starts. That is how `…/admin/mcp` (the panel
        // URL, one paste away from the right one) reached six configs and cost
        // an evening: the address was never asked whether it worked.
        //
        // probeMcpUrl POSTs the same `initialize` the agent will, so a pass
        // means the agent connects. On failure we leave the configs alone —
        // yesterday's working block beats today's unverified one — and the
        // status the caller receives still reports the real problem.
        const probeUrl = brainMcpUrl(url)
        const probe = await probeMcpUrl(probeUrl, resolvedTarget === 'remote' ? token : undefined)
        if (!probe.speaksMcp) {
          log.warn(
            `not rewriting MCP configs: ${probe.url} ${
              probe.reachable ? `answered ${probe.status} but not as an MCP server` : `unreachable (${probe.error})`
            }`,
          )
          throw new Error('endpoint did not answer as an MCP server')
        }
        /*
         * What is this token? Asked once, here, where the URL and the secret
         * both already are — `syncManagedMcpConfigs` is filesystem-only and
         * must not grow a network call it cannot be tested without.
         *
         * This is not hypothetical. Every caller (Connect.tsx, Settings.tsx,
         * useStore) hands that function the app's `connectToken`, and in Mini
         * that token is the admin one. On 2026-09-15 opening Connect wrote
         * `btk_igum…` into three Antigravity configs — the right to mint tokens
         * and change server behaviour, sitting in an agent's config file.
         */
        const tokenRole =
          resolvedTarget === 'remote' && token
            ? (await probeTokenRole({ baseUrl: brainBaseUrl(url), token })).role
            : undefined
        if (tokenRole === 'admin' || tokenRole === 'scoped') {
          log.warn(
            'not writing this token into agent configs: it is an admin or scoped token — mint an agent token and use that',
          )
        }
        const sync = await syncManagedMcpConfigs({
          brainUrl: url,
          target: resolvedTarget,
          token: resolvedTarget === 'remote' ? token : undefined,
          tokenRole,
        })
        if (sync.updated.length) {
          log.info(
            'rewrote Pomnia MCP block:',
            sync.updated.map((u) => `${u.id} ${u.from} → ${u.to}`).join('; '),
          )
        }
      } catch (e) {
        log.warn('mcp config sync failed:', (e as Error).message)
      }
    }
    const probeOpts = {
      probe: true as const,
      token: resolvedTarget === 'embedded' ? undefined : token,
      expectedBaseUrl: url || undefined,
    }
    if (!url) {
      const clients = await checkAllClients(probeOpts)
      return {
        clients,
        brain: { url: '', reachable: false, error: 'Brak skonfigurowanego URL serwera Brain' },
      }
    }
    const [clients, brain] = await Promise.all([
      checkAllClients(probeOpts),
      pingBrain(url, resolvedTarget === 'embedded' ? undefined : token),
    ])
    return { clients, brain }
  })

  trustedHandle(
    'connect:snippet',
    (
      _e,
      clientId: ClientId,
      brainUrl: string,
      token?: string,
      target?: 'embedded' | 'remote',
      brainMode?: boolean,
      remoteHub?: 'brain-core' | 'legacy-hub',
    ) =>
      buildSnippet(clientId, brainUrl, currentOS(), homeDir(), token, target ?? 'remote', {
        brainMode: !!brainMode,
        handshakePhrase: getHandshakePhrase(),
        handshakeEnabled: isHandshakeEnabled(),
        remoteHub: remoteHub === 'legacy-hub' ? 'legacy-hub' : 'brain-core',
      }),
  )

  /** One-click: write Brain Mode rule (with current Handshake phrase) to the client rules path. */
  trustedHandle('connect:write-brief', async (_e, clientId: ClientId) => {
    const snippet = buildSnippet(
      clientId,
      'http://127.0.0.1:7862',
      currentOS(),
      homeDir(),
      undefined,
      'embedded',
      {
        brainMode: true,
        handshakePhrase: getHandshakePhrase(),
        handshakeEnabled: isHandshakeEnabled(),
      },
    )
    if (!snippet.brief?.filePath || !snippet.brief.content) {
      return { ok: false as const, error: 'no_brief_path' as const }
    }
    const filePath = snippet.brief.filePath
    try {
      await fs.mkdir(dirname(filePath), { recursive: true })
      // Dedicated rule files (Cursor pomnia.mdc): full overwrite keeps YAML frontmatter clean.
      // Shared files (CLAUDE.md / GEMINI.md): upsert marked Pomnia block at top.
      let next: string
      if (snippet.brief.mode === 'create-if-missing') {
        next = snippet.brief.content.endsWith('\n')
          ? snippet.brief.content
          : `${snippet.brief.content}\n`
      } else {
        let existing = ''
        try {
          existing = await fs.readFile(filePath, 'utf8')
        } catch (e) {
          // Only "there is no file yet" means create. Any other read failure —
          // a lock, a permission denial — used to land here too, and the write
          // below would then upsert into an empty string and replace whatever
          // the user actually had in their CLAUDE.md or rules file.
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
        next = upsertPomniaBrainBrief(existing, snippet.brief.content)
      }
      await fs.writeFile(filePath, next, 'utf8')
      let handshakePath: string | undefined
      if (snippet.handshakeBrief?.filePath && snippet.handshakeBrief.content) {
        handshakePath = snippet.handshakeBrief.filePath
        await fs.mkdir(dirname(handshakePath), { recursive: true })
        const hs = snippet.handshakeBrief.content.endsWith('\n')
          ? snippet.handshakeBrief.content
          : `${snippet.handshakeBrief.content}\n`
        await fs.writeFile(handshakePath, hs, 'utf8')
      }
      const agents = await syncVaultAgentsHandshake(vaultPath)
      return {
        ok: true as const,
        path: filePath,
        bytes: Buffer.byteLength(next, 'utf8'),
        handshakePath,
        agentsPath: agents.path,
      }
    } catch (e) {
      return {
        ok: false as const,
        error: 'write_failed' as const,
        detail: e instanceof Error ? e.message : String(e),
        path: filePath,
      }
    }
  })


  /**
   * Agents the server has actually seen, as they introduced themselves.
   *
   * A brain-core older than 0.1.78 does not serve this. `supported: false`
   * says so rather than returning an empty list, because 'nobody has
   * connected' and 'this server cannot tell you' are different answers and
   * showing the first for the second is how a UI lies.
   */
  /*
   * 'Do Pomnia' — Mini's way of getting material into a memory it does not
   * hold. Parsing happens here because doc-parser and the export readers are
   * main-process code; the renderer only ever sees counts and names.
   */
  /*
   * Skills and prompts on the server. The admin token stays here; the renderer
   * sends a name or a path and gets text back.
   */
  const skillsAuth = (): { url?: string; token?: string } => {
    const s = getAppSettings()
    return { url: s.brainMcpUrl, token: tokenFor('admin') }
  }

  trustedHandle('skills:remoteList', async () => {
    const a = skillsAuth()
    return listRemoteSkills(a.url, a.token)
  })

  trustedHandle(
    'skills:remoteListIn',
    async (_e, opts: { category?: string; query?: string; offset?: number }) => {
      const a = skillsAuth()
      return listRemoteSkillsIn(
        {
          category: opts?.category ? String(opts.category) : undefined,
          query: opts?.query ? String(opts.query) : undefined,
          offset: Number(opts?.offset ?? 0) || 0,
        },
        a.url,
        a.token,
      )
    },
  )

  trustedHandle('skills:remoteRead', async (_e, path: string) => {
    const a = skillsAuth()
    return readRemoteSkill(String(path ?? ''), a.url, a.token)
  })

  trustedHandle('skills:remoteWrite', async (_e, path: string, content: string) => {
    const a = skillsAuth()
    return writeRemoteSkill(String(path ?? ''), String(content ?? ''), a.url, a.token)
  })

  trustedHandle('skills:remoteDelete', async (_e, path: string) => {
    const a = skillsAuth()
    return deleteRemoteSkill(String(path ?? ''), a.url, a.token)
  })

  trustedHandle('prompts:remoteDelete', async (_e, name: string) => {
    const a = skillsAuth()
    return deleteRemotePrompt(String(name ?? ''), a.url, a.token)
  })

  trustedHandle('prompts:remoteList', async () => {
    const a = skillsAuth()
    return listRemotePrompts(a.url, a.token)
  })

  trustedHandle('prompts:remoteRead', async (_e, name: string) => {
    const a = skillsAuth()
    return readRemotePrompt(String(name ?? ''), a.url, a.token)
  })

  trustedHandle('prompts:remoteWrite', async (_e, name: string, content: string) => {
    const a = skillsAuth()
    return writeRemotePrompt(String(name ?? ''), String(content ?? ''), a.url, a.token)
  })

  trustedHandle('prompts:remoteCreate', async (_e, name: string, content: string) => {
    const a = skillsAuth()
    return createRemotePrompt(String(name ?? ''), String(content ?? ''), a.url, a.token)
  })

  trustedHandle('mini:ingestState', async () => {
    const st = await stagedStats(app.getPath('userData'))
    const rate = getAppSettings().uploadRate ?? null
    return {
      staged: st.notes,
      bytes: st.bytes,
      // null until a real upload has been timed. A guessed ETA is believed
      // because it carries a unit, and it is wrong by whatever the link is.
      etaSeconds: estimateSeconds(st.bytes, rate),
      rateSamples: rate?.samples ?? 0,
    }
  })

  trustedHandle('skills:pickBook', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      // Books only — this path builds a skill, not an import, and a chat export
      // has no chapters to index.
      filters: [{ name: 'Ksiazka', extensions: ['pdf', 'epub', 'docx', 'md', 'txt'] }],
    })
    return r.canceled ? null : r.filePaths[0]
  })

  trustedHandle('mini:ingestPick', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile', 'multiSelections'],
      filters: [
        // One entry, deliberately: asking someone to classify their own file
        // before opening it is the question this module exists to avoid.
        { name: 'Pomnia', extensions: ['pdf', 'docx', 'epub', 'md', 'txt', 'zip', 'json', 'jsonl'] },
      ],
    })
    return r.canceled ? [] : r.filePaths
  })

  trustedHandle(
    'mini:ingestFiles',
    async (
      _e,
      paths: string[],
      opts?: { ollamaUrl?: string; model?: string; ocr?: boolean; ocrPages?: number },
    ) =>
      ingestFiles(app.getPath('userData'), Array.isArray(paths) ? paths : [], {
        // Fall back to the saved Ollama, so the address is configured once
        // rather than being re-typed on every import.
        ollamaUrl: opts?.ollamaUrl?.trim() || getAppSettings().ollamaUrl,
        model: opts?.model,
        ocr: opts?.ocr !== false,
        ocrPages: opts?.ocrPages,
        // A whole-book OCR is ten minutes. Without this the window shows a
        // spinner for all of it, which looks exactly like a hang.
        onProgress: (ev) => win?.webContents.send('mini:ingestProgress', ev),
      }),
  )

  trustedHandle('mini:ingestPush', async () => {
    const s = getAppSettings()
    const userData = app.getPath('userData')
    const started = Date.now()
    const r = await pushStagedNotes({
      stagingRoot: stagingRoot(userData),
      target: brainBaseUrl(s.brainMcpUrl ?? ''),
      adminToken: tokenFor('vault-write'),
      staged: await stagedCount(userData),
    })
    if (r.ok) {
      // Measure what actually happened, so the next upload can be estimated
      // from this link rather than from an assumption about links.
      const rate = recordUpload(s.uploadRate ?? null, r.result.bytesUploaded, Date.now() - started)
      if (rate) await setAppSettings({ uploadRate: rate })
    }
    // Only clear what the server confirmed it took. Clearing on any answer
    // would throw away a 400-page parse because one file in the batch failed.
    if (r.ok && r.result.failed.length === 0) await clearStaging(userData)
    return r
  })

  trustedHandle('mini:ingestClear', async () => {
    await clearStaging(app.getPath('userData'))
    return { staged: 0 }
  })

  trustedHandle('mcp:seenClients', async (_e, brainUrl: string, token?: string) => {
    const base = brainBaseUrl(brainUrl || '')
    if (!base) return { supported: false, clients: [] }
    try {
      const r = await fetch(brainClientsUrl(brainUrl), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(6000),
      })
      if (!r.ok) return { supported: false, clients: [] }
      const body = (await r.json()) as { clients?: unknown }
      return { supported: true, clients: Array.isArray(body.clients) ? body.clients : [] }
    } catch {
      return { supported: false, clients: [] }
    }
  })


  /**
   * Take one pasted token and work out what to do with it.
   *
   * Mini asked for two — an agent Bearer and an admin token — in two identical
   * password fields, and expected the person to know which was which. The
   * server can answer that in one request, so it does.
   *
   * An admin token is kept here and never returned: main is the only process
   * that holds its value. An agent token is minted from it in the same step,
   * because that is the only reason Mini needs one, and handed back for the
   * snippet the page builds.
   */
  /**
   * Is the stored admin token still accepted?
   *
   * `replica.hasToken` only says one was saved. A token gets rotated, revoked,
   * or replaced on the server, and Mini went on displaying "admin token in
   * hand" while every call it made was being refused — which surfaced as
   * screens that failed for no stated reason. This asks the server.
   */
  trustedHandle('connect:tokenStatus', async () => {
    const s = getAppSettings()
    const url = (s.brainMcpUrl ?? '').trim()
    const token = tokenFor('admin') ?? ''
    if (!url) return { state: 'no-target' as const, detail: '' }
    if (!token) return { state: 'missing' as const, detail: '' }
    const probe = await probeTokenRole({ baseUrl: brainBaseUrl(url), token })
    // A field-only agent token used to be sent on the next admin call and
    // come back as write_needs_admin. Remember that it is an agent token so
    // the next call is refused here instead of at the server.
    if (
      probe.role === 'not-admin' &&
      !s.replicaToken?.trim() &&
      s.connectToken?.trim() &&
      !s.connectIsAgent
    ) {
      await setAppSettings({ connectIsAgent: true })
    }
    // A scoped Mini token is accepted for the routes Mini uses. The window
    // only has an "admin token is live" lamp; that lamp is the right one.
    const state = probe.role === 'scoped' ? 'admin' : probe.role
    return { state, detail: probe.detail }
  })

  trustedHandle(
    'connect:tokenAdopt',
    async (_e, brainUrl: string, token: string) => {
      const base = brainBaseUrl(brainUrl)
      const clean = token.trim()
      if (!clean) return { role: 'not-admin' as const, detail: 'empty', agentToken: '' }

      const probe = await probeTokenRole({ baseUrl: base, token: clean })
      if (probe.role === 'scoped') {
        // Already least-privilege. Keep it for Mini's routes; do not put it
        // in the field that agent configs are written from.
        const patch = adoptSettingsPatch({ pasted: clean, role: 'scoped' })
        if (patch) await setAppSettings(patch)
        void checkHealthNow().then(() => refreshTrayTooltip())
        return { role: 'scoped' as const, detail: probe.detail, agentToken: '' }
      }
      if (probe.role !== 'admin') {
        // Not admin: the field becomes this token. The stored admin token, if
        // any, stays — an agent paste must not wipe it.
        const patch = adoptSettingsPatch({ pasted: clean, role: probe.role === 'unreachable' ? 'unreachable' : 'not-admin' })
        if (patch) await setAppSettings(patch)
        return { role: probe.role, detail: probe.detail, agentToken: probe.role === 'unreachable' ? '' : clean }
      }

      // Mint with the paste, not with whatever admin token was already stored.
      // A new admin paste has to replace the old one.
      const host = (() => {
        try {
          return new URL(base).hostname
        } catch {
          return 'pomnia'
        }
      })()
      let minted = ''
      let scoped = ''
      let mintError = ''
      try {
        const created = await createMcpToken(base, `${host}-${new Date().toISOString().slice(0, 10)}`, {
          token: clean,
        })
        minted = created.token ?? ''
      } catch (e) {
        // The admin token is stored either way on an old server. Only minting
        // failed, most often because a token of that name exists already.
        mintError = (e as Error).message
      }
      // A server that answered whoami understands scopes. Mint the Mini set
      // and drop the full admin paste. If that mint fails, keep the paste —
      // the old replicaToken path — so Mini still works.
      if (probe.via === 'whoami') {
        try {
          const created = await createMcpToken(base, `mini-${Date.now().toString(36)}`, {
            token: clean,
            role: 'agent',
            scopes: MINI_TOKEN_SCOPES,
          })
          scoped = created.token ?? ''
        } catch (e) {
          if (!mintError) mintError = (e as Error).message
        }
      }
      const patch = adoptSettingsPatch({
        pasted: clean,
        role: 'admin',
        mintedAgent: minted,
        mintedScoped: scoped,
      })
      if (patch) await setAppSettings(patch)
      void checkHealthNow().then(() => refreshTrayTooltip())
      if (scoped) {
        return { role: 'scoped' as const, detail: probe.detail, agentToken: minted }
      }
      if (!minted) return { role: 'admin' as const, detail: mintError, agentToken: '' }
      return { role: 'admin' as const, detail: probe.detail, agentToken: minted }
    },
  )

  trustedHandle(
    'connect:mcpTokenCreate',
    async (_e, brainUrl: string, name: string, explicit?: string) => {
      // Admin credential only. After adopt the field is an agent token, and
      // sending that here is a 403. On success the field becomes the new
      // agent token and the credential that was accepted stays in replicaToken,
      // in the same write, before this returns.
      if (getAppSettings().replicaIsScoped && !explicit?.trim()) {
        throw new Error(
          'the stored Mini token cannot mint tokens — paste an admin token to issue another agent token',
        )
      }
      const used = tokenFor('admin', explicit)
      if (!used) {
        throw new Error('creating a token needs the stored admin token, not the agent token in the field')
      }
      const minted = await createMcpToken(brainUrl, name, { token: used })
      await setAppSettings({
        // A scoped replica stays the operating credential. Replacing it with
        // the admin paste would put a full admin token back on disk.
        ...(getAppSettings().replicaIsScoped ? {} : { replicaToken: used }),
        ...(minted.token ? { connectToken: minted.token, connectIsAgent: true } : {}),
      })
      return minted
    },
  )

  const inboxCall = () => {
    const s = getAppSettings()
    return { brainUrl: s.brainMcpUrl, token: tokenFor('admin') }
  }
  trustedHandle('inbox:list', async () => listRemoteInbox(inboxCall()))
  trustedHandle('inbox:accept', async (_e, id: string, dest: 'notes' | 'sessions') =>
    acceptRemoteInbox({ ...inboxCall(), id, dest }),
  )
  trustedHandle('inbox:discard', async (_e, id: string) => discardRemoteInbox({ ...inboxCall(), id }))

  trustedOn('win:minimize', () => {
    if (shouldHideOnMinimize()) {
      win?.hide()
      maybeShowFloatingOnHide(!!vault)
    } else {
      win?.minimize()
      maybeShowFloatingOnHide(!!vault)
    }
  })
  trustedOn('win:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()))
  trustedOn('win:close', () => win?.close())
}

/**
 * One Pomnia per machine, enforced before anything opens.
 *
 * The vault records its writer in state/vault-writer.json so two machines
 * cannot both write one corpus. That identity is stable *per installation*,
 * which is exactly right for the case it was built for and no help at all
 * here: two copies of the same install read the marker, each sees its own id,
 * and both write. The mechanism against split-brain cannot see this kind.
 *
 * What two instances actually do to a vault: two indexers on one library.db,
 * two distill passes over the same sessions, two writers appending notes with
 * ids each generated without knowing about the other. The second brain-core
 * finds :7862 taken and adopts the first, so even the port collision — the one
 * symptom that would have been loud — resolves itself quietly.
 *
 * This has to run before whenReady: by the time a window exists, the second
 * process has already opened files.
 */
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  log.info('another Pomnia already has the lock — handing the window over and exiting')
  app.quit()
} else {
  app.on('second-instance', () => {
    // Someone clicked the icon again. Show them the Pomnia they already have,
    // rather than nothing at all — an app that vanishes on launch reads as
    // broken, and they will click it a third time.
    if (!win) return
    if (win.isMinimized()) win.restore()
    if (!win.isVisible()) win.show()
    win.focus()
  })
}

/**
 * Mini keeps its own user data.
 *
 * Electron derives userData from the packaged package.json name, which is the
 * same for both flavours — so a Mini build lands in %APPDATA%/pomnia beside an
 * installed full Desktop and they share one app-settings.json, one vault
 * pointer and one token. Two programs writing one file is the fault this
 * project spent the week removing; shipping a test build that can do it to a
 * working install would be worse than not shipping one.
 *
 * Set before whenReady: Electron resolves userData on first access, and a
 * later rename leaves anything already read pointing at the old path.
 */
const identity = processIdentity(MAIN_FLAVOUR)
if (identity.retargetUserData) {
  app.setName(identity.appName)
  app.setPath('userData', join(app.getPath('appData'), identity.userDataDirName))
}

app.whenReady().then(async () => {
  // app.quit() asks; it does not stop this callback from running first. Without
  // this line the losing process would still migrate AppData and open the vault
  // on its way out — the exact work the lock exists to prevent.
  if (!gotSingleInstanceLock) return
  await migrateLegacyAppData()
  await migrateMiniUserDataIfNeeded()
  initFileLog(join(app.getPath('userData'), 'logs'))
  log.info('Pomnia starting', app.getVersion())
  await fs.mkdir(brainDir(), { recursive: true })
  await migrateBrainIndexFile(brainDir())
  await loadAppSettings()
  await migrateAppModeIfNeeded()
  try {
    await resolveOllamaTransport()
  } catch (e) {
    log.warn('ollama relay warm-up:', e)
  }

  // Delayed so it never competes with startup, and never blocks it. Until this
  // existed, whoever installed a build stayed on it forever — every fix we ship
  // reached nobody who already had the app.
  setTimeout(() => {
    void checkForUpdate(app.getVersion()).then((info) => {
      if (!info) return
      log.info(`update available: ${info.version} (running ${app.getVersion()})`)
      sendAppToast({
        kind: 'info',
        title: m().updateAvailableTitle(info.version),
        detail: m().updateAvailableDetail(app.getVersion()),
      })
    })
  }, 20_000)
  applyLoginItemSettings()
  initActivityReplayStore(app.getPath('userData'))
  await loadLastActivityReplay()
  registerIpc()
  createWindow()
  if (win) {
    void initTray(win, requestQuit).catch((e: unknown) =>
      log.warn('tray not initialised:', (e as Error).message),
    )
  }

  /*
   * Watch the connection whether or not anyone is looking at a window.
   *
   * The failure this exists for is silent: a token gets revoked, every screen
   * starts failing, and the first sign of it is an agent answering from nothing
   * mid-conversation. The app knew; nothing said so.
   */
  startHealthWatch((state, recovered) => {
    refreshTrayTooltip()
    if (recovered) {
      showHealthNotification(m().healthOkTitle, m().healthOkBody)
      return
    }
    showHealthNotification(
      m().healthAlertTitle,
      state === 'unauthorized'
        ? m().healthAlertUnauthorized
        : state === 'no-target'
          ? m().healthAlertNoTarget
          : m().healthAlertUnreachable,
    )
  })
  // Ephemeral profile preview — Ctrl+Shift+U (avoid P clash with print / other apps).
  const hkProfile = globalShortcut.register('CommandOrControl+Shift+U', () => {
    // A hotkey that does nothing and says nothing is indistinguishable from a
    // hotkey that is not registered — and this one builds a preview from the
    // brain index, which has plenty of ways to fail.
    void showProfilePreview()
      .then(() => {
        if (win) refreshTrayMenu(win, requestQuit)
      })
      .catch((e: unknown) => {
        log.warn('profile preview failed:', (e as Error).message)
        sendAppToast({
          kind: 'error',
          title: m().profilePreviewFailed,
          detail: (e as Error).message,
        })
      })
  })
  if (!hkProfile) log.warn('profile preview hotkey Ctrl+Shift+U not registered (conflict?)')
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else win?.show()
  })
})

app.on('window-all-closed', () => {
  if (forceQuit || process.platform === 'darwin') return
  // Hidden-to-tray keeps the window alive; only quit when explicitly requested.
  if (win && !win.isDestroyed() && !win.isVisible()) return
  app.quit()
})
