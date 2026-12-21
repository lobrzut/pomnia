// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/** Polish + English UI chrome labels. Brain knowledge stays auto bilingual (no knowledgeLang). */

import type { VramProfileId } from '@core/brain/profiles'
import type { VersionSkewAssessment } from '@core/brain/versionSkew'
import { formatVersionSkew } from '@core/brain/versionSkew'
import { formatPipelineProgressLabel } from '@core/pipelineLabels.js'
import type { ActivityState } from './types'
import { getUiLocale } from './uiLocale'
import { plCount } from './plPlural'
import { formatBytes, formatDuration } from '@core/brain/uploadEstimate'

const ACTIVITY_KIND_PL: Record<Exclude<ActivityState['kind'], 'idle'>, string> = {
  distill: 'destylacja',
  'doc-import': 'import dokumentu',
  'brain-start': 'uruchamianie Brain',
  indexing: 'indeksowanie',
  embed: 'embeddingi',
  'mcp-query': 'zapytanie MCP',
  finale: 'indeks gotowy',
}

const ACTIVITY_KIND_EN: Record<Exclude<ActivityState['kind'], 'idle'>, string> = {
  distill: 'distillation',
  'doc-import': 'document import',
  'brain-start': 'starting Brain',
  indexing: 'indexing',
  embed: 'embeddings',
  'mcp-query': 'MCP query',
  finale: 'index ready',
}

function truncateDetail(s: string, max = 60): string {
  const t = s.trim()
  if (t.length <= max) return t
  return `${t.slice(0, max - 1)}…`
}

export const formatBrainProgressLabel = formatPipelineProgressLabel

export function formatActivityBanner(state: ActivityState): string {
  if (state.kind === 'idle') return ''
  const kind = ACTIVITY_KIND_PL[state.kind]
  const progress =
    state.done != null && state.total != null && state.total > 0 ? ` (${state.done}/${state.total})` : ''
  const detail = state.detail ? ` · ${truncateDetail(state.detail)}` : ''
  return `Trwa: ${kind}${progress}${detail}`
}

function formatActivityBannerEn(state: ActivityState): string {
  if (state.kind === 'idle') return ''
  const kind = ACTIVITY_KIND_EN[state.kind]
  const progress =
    state.done != null && state.total != null && state.total > 0 ? ` (${state.done}/${state.total})` : ''
  const detail = state.detail ? ` · ${truncateDetail(state.detail)}` : ''
  return `In progress: ${kind}${progress}${detail}`
}

export function formatFlowLastMcpBadge(tool: string): string {
  const t = tool.trim() || 'MCP'
  return `Ostatnie: ${t} · przed chwilą`
}

function formatFlowLastMcpBadgeEn(tool: string): string {
  const t = tool.trim() || 'MCP'
  return `Last: ${t} · just now`
}

export function formatFlowLiveBadge(state: ActivityState): string {
  if (state.kind === 'idle') return ''
  if (state.kind === 'finale') return 'Gotowe: pamięć zindeksowana'
  if (state.kind === 'mcp-query') {
    const tool = state.phase ?? ''
    const toolNames = new Set(['search_library', 'get_skill', 'run_skill', 'list_skills', 'list_cli_skills'])
    if (tool === 'search_library' || (state.detail && !toolNames.has(state.detail))) {
      return 'Na żywo: wyszukiwanie w Brain'
    }
    if (tool === 'get_skill' || tool === 'run_skill') return 'Na żywo: skill z Brain'
    return 'Na żywo: zapytanie MCP'
  }
  const kind = ACTIVITY_KIND_PL[state.kind]
  const progress =
    state.done != null && state.total != null && state.total > 0 ? ` ${state.done}/${state.total}` : ''
  return `Na żywo: ${kind}${progress}`
}

function formatFlowLiveBadgeEn(state: ActivityState): string {
  if (state.kind === 'idle') return ''
  if (state.kind === 'finale') return 'Done: memory indexed'
  if (state.kind === 'mcp-query') {
    const tool = state.phase ?? ''
    const toolNames = new Set(['search_library', 'get_skill', 'run_skill', 'list_skills', 'list_cli_skills'])
    if (tool === 'search_library' || (state.detail && !toolNames.has(state.detail))) {
      return 'Live: searching Brain'
    }
    if (tool === 'get_skill' || tool === 'run_skill') return 'Live: Brain skill'
    return 'Live: MCP query'
  }
  const kind = ACTIVITY_KIND_EN[state.kind]
  const progress =
    state.done != null && state.total != null && state.total > 0 ? ` ${state.done}/${state.total}` : ''
  return `Live: ${kind}${progress}`
}

/** Large on-diagram status banner during focus mode. */
export function formatFlowFocusBanner(state: ActivityState): string {
  if (state.kind === 'idle') return ''
  if (state.kind === 'finale') return 'Teraz: indeks gotowy — pamięć dostępna dla agenta'
  if (state.kind === 'mcp-query') {
    const tool = state.phase ?? ''
    const toolNames = new Set(['search_library', 'get_skill', 'run_skill', 'list_skills', 'list_cli_skills'])
    if (tool === 'search_library' || (state.detail && !toolNames.has(state.detail))) {
      return 'Teraz: wyszukiwanie w Brain'
    }
    if (tool === 'get_skill' || tool === 'run_skill') return 'Teraz: ładowanie skilla z Brain'
    return 'Teraz: zapytanie MCP'
  }
  const kind = ACTIVITY_KIND_PL[state.kind]
  const progress =
    state.done != null && state.total != null && state.total > 0 ? ` ${state.done}/${state.total}` : ''
  const detail = state.detail ? ` · ${truncateDetail(state.detail, 60)}` : ''
  return `Teraz: ${kind}${progress}${detail}`
}

function formatFlowFocusBannerEn(state: ActivityState): string {
  if (state.kind === 'idle') return ''
  if (state.kind === 'finale') return 'Now: index ready — memory available to the agent'
  if (state.kind === 'mcp-query') {
    const tool = state.phase ?? ''
    const toolNames = new Set(['search_library', 'get_skill', 'run_skill', 'list_skills', 'list_cli_skills'])
    if (tool === 'search_library' || (state.detail && !toolNames.has(state.detail))) {
      return 'Now: searching Brain'
    }
    if (tool === 'get_skill' || tool === 'run_skill') return 'Now: loading Brain skill'
    return 'Now: MCP query'
  }
  const kind = ACTIVITY_KIND_EN[state.kind]
  const progress =
    state.done != null && state.total != null && state.total > 0 ? ` ${state.done}/${state.total}` : ''
  const detail = state.detail ? ` · ${truncateDetail(state.detail, 60)}` : ''
  return `Now: ${kind}${progress}${detail}`
}

export interface UiLabels {
  distill: string
  distillBacklog: (n: number) => string
  /** Full re-distill — must NEVER share distillBacklog / distill wording. */
  runPipeline: string
  redistillEverythingConfirm: (conversationCount: number) => string
  deployToBrain: string
  remoteDeployLead: string
  embedded: string
  remote: string
  reindex: string
  /** Stops just the index pass — the brain (and every agent's MCP) stays up. */
  reindexCancel: string
  mcpConnect: string
  brainPageTitle: string
  brainPageLead: string
  /** Advanced Ollama card when Master is remote — distill endpoint, not install gate. */
  brainOllamaDistillTitle: string
  brainOllamaDistillLead: string
  brainOllamaProfileLead: string
  brainOllamaDistillOfflineHint: string
  brainDistillSelectedHint: (model: string, profile: string) => string
  brainAttachExport: string
  brainAttachExportHint: string
  quarantineTitle: string
  quarantineLead: string
  quarantineHeader: (count: number) => string
  quarantineWeakToggle: (count: number) => string
  quarantineEmpty: string
  quarantineSearchPlaceholder: string
  quarantineNoMatches: string
  quarantineSelectToRead: string
  quarantineMetaQuality: string
  quarantineMetaMsgCount: string
  quarantinePromote: string
  quarantinePromotedToast: (name: string) => string
  quarantinePromoteFailed: string
  quarantineDelete: string
  quarantineDeleteConfirm: (name: string) => string
  quarantineDeletedToast: (name: string) => string
  quarantineDeleteFailed: string
  quarantineDeleteAll: string
  quarantineDeleteAllConfirm: (count: number) => string
  quarantineDeletedAllToast: (count: number) => string
  quarantineDeleteAllFailed: string
  quarantineVaultClosed: string
  onboardingFirstRun: string
  onboardingSidebarFooter: string
  onboardingStepWelcome: string
  onboardingStepStart: string
  onboardingStepVault: string
  onboardingStepBackup: string
  onboardingStepEngine: string
  onboardingStepMemory: string
  onboardingStepConnect: string
  onboardingStepReady: string
  onboardingWelcomeTitle: string
  onboardingWelcomeLeadSimple: string
  onboardingWelcomeLeadFull: string
  onboardingWelcomeCtaSimple: string
  onboardingWelcomeCtaFull: string
  onboardingValueCollectTitle: string
  onboardingValueCollectText: string
  onboardingValueEncryptTitle: string
  onboardingValueEncryptText: string
  onboardingValueRecallTitle: string
  onboardingValueRecallText: string
  onboardingVaultTitle: string
  onboardingVaultLead: string
  onboardingVaultLeadHint: string
  onboardingVaultCreateTab: string
  onboardingVaultOpenTab: string
  onboardingVaultNewFolder: string
  onboardingVaultFolder: string
  onboardingVaultCreateContinue: string
  onboardingVaultUnlockContinue: string
  onboardingPassphrase: string
  onboardingConfirmPass: string
  onboardingPassMismatch: string
  onboardingVaultCryptoHint: string
  onboardingEnterApp: string
  onboardingBackupTitle: string
  onboardingBackupLead: string
  onboardingBackupScanning: string
  onboardingBackupNone: string
  onboardingBackupChats: (n: number) => string
  onboardingBackupBackingUp: string
  onboardingBackupSkip: string
  onboardingBackupNow: string
  onboardingEngineTitle: string
  onboardingEngineLead: string
  onboardingEngineLeadHint: string
  onboardingEngineLocal: string
  onboardingEngineLocalHint: (url: string) => string
  onboardingEngineRemote: string
  onboardingEngineRemoteHint: string
  onboardingEngineMasterUrl: string
  onboardingEngineTestConn: string
  onboardingEngineRemoteOk: string
  onboardingEngineRemoteFail: string
  onboardingEngineRemoteWrongEngine: (engine: string) => string
  onboardingEngineRemoteUntested: string
  settingsEngineNow: (where: string) => string
  settingsEngineLocal: string
  settingsEngineRemote: string
  settingsEngineWhereToSwitch: string
  vaultReplicaTitle: string
  vaultReplicaBadge: string
  vaultReplicaLead: string
  vaultReplicaAction: string
  vaultReplicaFailed: string
  vaultReplicaUrl: string
  vaultReplicaLegacyToken: string
  vaultReplicaTokenSaved: string
  vaultReplicaTokenSaveAction: string
  vaultReplicaTokenClearAction: string
  vaultReplicaTokenCleared: string
  vaultReplicaAuto: string
  vaultReplicaAutoHint: string
  vaultReplicaTokenOwn: string
  vaultReplicaTokenBorrowed: string
  vaultReplicaLast: string
  vaultReplicaLastOk: (uploaded: number, unchanged: number) => string
  vaultReplicaNoUrl: string
  // ── update card ──────────────────────────────────────────────────────────
  updateIdle: string
  updateAvailable: (latest: string) => string
  updateUnreachable: (detail: string) => string
  updateCurrent: string
  updateCheckNow: string
  updateDownload: string
  updateNoConnection: string
  /** Extra honesty under the update card on Linux (AppImage/deb — no silent install). */
  updateLinuxHint: string
  // ── data locations (Settings) ────────────────────────────────────────────
  dataLocationsTitle: string
  dataLocationsLeadMini: string
  dataLocationsWipeMini: string
  dataLocationsLead: string
  dataLocationsUserData: string
  dataLocationsIndex: string
  dataLocationsLogs: string
  dataLocationsVault: string
  dataLocationsVaultLocked: string
  dataLocationsPlaintext: string
  dataLocationsWipe: string
  dataLocationsOpenUserData: string
  dataLocationsOpenBrain: string
  dataLocationsOwnership: string
  dataLocationsInstallForm: (form: string) => string
  // ── connect: client state ────────────────────────────────────────────────
  clientWired: string
  clientUnreachable: string
  clientPartial: string
  clientConfigError: string
  clientNone: string
  // ── connect: token + snippet ─────────────────────────────────────────────
  tokenSavedDetail: string
  tokenCreateFailed: string
  tokenCreateFailedDetail: (msg: string) => string
  snippetBuildFailed: string
  copyFailed: string
  copied: string
  copyEmpty: string
  copiedChars: (n: number) => string
  skillLeftBehindFiles: (files: string[]) => string
  statusCheckFailed: string
  embeddedSnippetHint: string
  urlChangeHint: string
  snippetFilePath: string
  snippetWholeFile: string
  snippetPasteWhole: string
  snippetCreateOverwrite: string
  snippetRulePath: string
  // ── settings: health + integrity ─────────────────────────────────────────
  healthVaultAction: string
  healthOllamaMissing: string
  healthOllamaUnreachable: (url: string) => string
  /** Remote brain: local Ollama is not required for search — hint distill URL. */
  healthOllamaOptionalRemote: (url: string) => string
  /** Short distill-only hint when remote brain and Ollama offline. */
  healthOllamaDistillHint: string
  healthCoreAction: string
  healthMcpUnreachable: string
  vaultIntegrityOk: string
  vaultIntegrityErrors: (n: number) => string
  vaultIntegrityChecked: (n: number) => string
  exportNoNotes: string
  exportOk: (n: number) => string
  exportFailed: string
  exportSnapshotEmptyDetail: (dir: string) => string
  healthDeployNotSet: string
  tokenCreatedTitle: (name: string) => string
  showClientInConnect: (name: string) => string
  brainReadOnly: string
  brainReadOnlyBy: (owner: string) => string
  brainStoppedStartInTab: string
  snippetLocalModeHint: string
  snippetRemoteBrainCoreHint: string
  /** Legacy Python hub 3×SSE snippet note. */
  onboardingEngineLooking: string
  onboardingEngineLookingAt: (url: string) => string
  onboardingEngineRunning: string
  onboardingEngineMoreModels: (n: number) => string
  onboardingEngineEmbedHint: (model: string) => string
  onboardingEngineDistillHint: (model: string, size: string) => string
  onboardingEngineModelsNeeded: string
  onboardingEngineEmbedMissing: (cmd: string) => string
  onboardingEngineDistillMissing: (cmd: string, size: string) => string
  /** In-app Ollama pull — same IPC path as Brain advanced; first-run must not require the terminal. */
  onboardingEnginePullBtn: string
  onboardingEngineCancelPull: string
  onboardingEngineNotFound: string
  onboardingEngineUnreachable: string
  onboardingEngineUnreachableDetail: (url: string) => string
  onboardingEngineOllamaUrl: string
  onboardingEngineInstall1: string
  onboardingEngineInstall2: string
  onboardingEngineInstall3: string
  onboardingEngineRecheck: string
  onboardingEngineRemoteOllamaOptional: string
  onboardingEngineSkip: string
  /** Distill refused until Ollama and the required models are present. */
  distillPreflightTitle: string
  distillPreflightLead: string
  distillPreflightChecking: string
  distillPreflightOllamaOk: (url: string) => string
  distillPreflightOllamaDownLocal: string
  distillPreflightOllamaDownRemote: (url: string) => string
  distillPreflightInstallLink: string
  distillPreflightEmbedOk: (model: string) => string
  distillPreflightEmbedMissing: (cmd: string) => string
  distillPreflightDistillOk: (model: string) => string
  distillPreflightDistillMissing: (cmd: string, size: string) => string
  distillPreflightDismiss: string
  distillPreflightContinue: string
  distillPreflightRecheck: string
  onboardingReadyDistillLead: string
  onboardingReadyEnterWithoutDistill: string
  onboardingContinue: string
  onboardingSimpleBrainTitle: string
  onboardingSimpleBrainLead: string
  onboardingSimpleBrainChecking: string
  onboardingSimpleBrainRunning: string
  onboardingSimpleBrainReady: string
  onboardingSimpleBrainReadyDetail: (url: string) => string
  onboardingSimpleBrainSkip: string
  onboardingSimpleBrainStart: string
  onboardingConnectTitle: string
  onboardingConnectLead: string
  onboardingConnectCopied: string
  onboardingConnectCopy: string
  onboardingConnectSkip: string
  onboardingReadyTitle: string
  onboardingReadyLeadDone: string
  onboardingReadyLeadPartial: string
  onboardingReadyVault: string
  onboardingReadyBackup: string
  onboardingReadySearch: string
  onboardingReadyRemote: string
  onboardingReadyMcp: string
  onboardingReadyMcpFirst: string
  onboardingSkipForNow: string
  onboardingBack: string
  embeddedBrain: string
  embeddedBrainStart: string
  embeddedBrainStop: string
  embeddedBrainStoppedToast: string
  toastModelReady: string
  /** Pull returned without error but Ollama still does not list the model. */
  toastModelStillMissing: (model: string) => string
  toastPullFailed: string
  toastLocalIndexRefreshed: string
  toastReindexFailed: string
  toastSearchFailed: string
  toastDeployed: string
  /** Some notes landed, some sub-step failed — the detail spells out which. */
  toastDeployPartial: string
  toastDeployFailed: string
  embeddedBrainStartBeforeConnect: string
  mintTokenBtn: string
  connectYourClients: string
  connectClientsConnected: (connected: number, total: number) => string
  connectDetectingClients: string
  connectNoClientsDetected: string
  connectNoClientsHintPrefix: string
  connectNoClientsHintLink: string
  connectNoClientsHintSuffix: string
  connectSnippetOpenFile: string
  connectSnippetChooseMode: string
  connectSnippetNewFile: string
  connectSnippetMerge: string
  connectCopyAction: string
  connectMergeKeysHint: (mcpKey: string) => string
  guideAltPath: string
  pendingIndexesWaiting: (n: number) => string
  healthModelMissing: (pullCmd: string) => string
  snapshotEmptyOption: string
  snapshotChatsOption: (label: string, chats: number, shortId: string) => string
  snapshotFilesBytes: (files: number, bytes: string) => string
  securityAesBullet: string
  securityScryptBullet: string
  securityContentAddressedBullet: string
  brainEmbedModelShared: string
  brainDashboardUrlLabel: string
  brainDistilledFolderLabel: string
  brainSearchPlaceholder: string
  brainSearchButton: string
  brainSearchEmpty: string
  brainAdvancedDistillTitle: string
  brainAdvancedOllamaNeed: string
  brainEmbeddedProcessHint: string
  vaultGateTitle: string
  vaultGateLead: string
  vaultGateUnlockTab: string
  vaultGateCreateTab: string
  vaultGateName: string
  vaultGateDefaultName: string
  vaultGateCreateSubmit: string
  vaultGateUnlockSubmit: string
  vaultPathPlaceholder: string
  brainServer: string
  searchKnowledge: string
  advanced: string
  simpleMode: string
  simpleModeHint: string
  systemTray: string
  closeToTray: string
  closeToTrayHint: string
  minimizeToTray: string
  minimizeToTrayHint: string
  openAtLogin: string
  openAtLoginHint: string
  colorScheme: string
  colorSchemeHint: string
  colorSchemeMint: string
  colorSchemeIris: string
  colorSchemeGlass: string
  /** Settings → Język interfejsu (UI chrome only). */
  uiLocale: string
  uiLocaleHint: string
  uiLocalePl: string
  uiLocaleEn: string
  floatingMonitorOnMinimize: string
  floatingMonitorOnMinimizeHint: string
  floatingMonitorIdleBadge: string
  /** Idle PiP status when embedded Brain is stopped. */
  floatingMonitorBrainOff: string
  floatingMonitorBrainStarting: string
  /** Pipeline progress bar, first tick — before the main process reports a phase. */
  brainPipelineStarting: string
  floatingMonitorBrainReady: string
  floatingMonitorBrainError: string
  floatingMonitorClose: string
  floatingMonitorPin: string
  floatingMonitorUnpin: string
  floatingMonitorOpenHint: string
  tokenAnyPlaceholder: string
  tokenAdoptAdmin: string
  tokenAdoptAdminDetail: string
  tokenAdoptAdminNoMint: string
  tokenAdoptScoped: string
  tokenAdoptScopedDetail: string
  inboxTitle: string
  inboxLead: string
  inboxEmpty: string
  inboxAcceptNotes: string
  inboxAcceptSessions: string
  inboxDiscard: string
  inboxNeedsNewerServer: string
  tokenAdoptAgent: string
  tokenAdoptAgentDetail: string
  tokenAdoptUnreachable: string
  tokenAdoptFailed: string
  tokenHaveAdmin: string
  tokenNoAdmin: string
  navImportMini: string
  ingestOllamaTitle: string
  ingestOllamaLead: string
  ingestOllamaHint: string
  ingestOllamaChecking: string
  ingestOllamaUnreachable: string
  ingestOllamaReady: (model: string) => string
  ingestOllamaModelMissing: (model: string) => string
  ingestModelPull: string
  ingestModelPulled: (model: string) => string
  ingestModelPullFailed: string
  ingestRawTitle: string
  ingestRawDetail: string
  ingestDropNow: string
  ingestBytes: (bytes: number) => string
  ingestEta: (seconds: number) => string
  ingestEtaUnknown: string
  ingestModelCustom: string
  ingestPushResult: (uploaded: number, unchanged: number, failed: number) => string
  ingestOcrLimit: string
  ingestOcrProgress: (done: number, total: number, file: string) => string
  ingestOcr: string
  ingestOcrHint: string
  skillsTitle: string
  skillsLead: string
  skillsRefresh: string
  skillsEmpty: string
  skillsCount: (n: number) => string
  skillsKind: (kind: 'brain' | 'cli' | 'other') => string
  skillsBackToList: string
  skillsSave: string
  /** Mini writes to a server, the full app writes to the vault on this disk. */
  skillsSaveLocal: string
  skillsSaveFailed: string
  skillsSaved: (name: string) => string
  skillsSavedUnchanged: string
  skillsSavedDetail: string
  skillsDirty: string
  skillsSavedHint: string
  /** Shown in the editor until the read for the open document has landed. */
  editorLoading: string
  skillsRemoteReason: (code: string) => string
  skillsOwnHeading: string
  skillsPacksHeading: string
  skillsCategoryCount: (n: number) => string
  skillsSearchPlaceholder: string
  skillsShowing: (shown: number, total: number) => string
  skillsNoMatch: string
  /** Next page of a category or a search. One click, one page. */
  skillsShowMore: string
  skillsBackToCategories: string
  promptsTitle: string
  promptsLead: string
  promptsLeadLocal: string
  promptsRefresh: string
  promptsEmpty: string
  promptsCount: (n: number) => string
  promptsArgsLabel: string
  promptsNoArgs: string
  promptsRequiredMark: string
  promptsNewName: string
  promptsCreate: string
  promptsCreated: (name: string) => string
  promptsSaved: (name: string) => string
  promptsNameBad: string
  promptsAlreadyExists: (name: string) => string
  promptsOpenExisting: string
  promptsOpenFile: string
  promptsOpenFolder: string
  promptsHowItReaches: string
  tokenStatusChecking: string
  tokenStatusOk: string
  tokenStatusRejected: string
  tokenStatusUnreachable: string
  tokenStatusMissing: string
  tokenRecheck: string
  rowDelete: string
  rowDeleteConfirm: string
  rowEdit: string
  rowCopyReference: string
  rowCopyText: string
  /** Category row: the click still opens the folder. This copies the pointer. */
  rowCopyCategory: string
  rowCopyCategoryHint: string
  copiedReference: string
  copiedCategory: string
  copiedTextInstead: string
  pickAdd: string
  pickAddCategory: string
  pickUnavailable: string
  pickSummary: (skills: number, prompts: number, categories: number) => string
  pickCopy: string
  pickClear: string
  skillDeleted: (name: string) => string
  promptDeleted: (name: string) => string
  skillsCategorySection: (category: string) => string
  skillsUncategorised: string
  ingestTitle: string
  ingestLead: string
  ingestPick: string
  ingestFormats: string
  ingestNoteCount: (n: number) => string
  ingestStaged: (n: number) => string
  ingestNothingStaged: string
  ingestSend: string
  ingestClear: string
  ingestSendHint: string
  ingestParseFailed: string
  ingestParsedWithErrors: (ok: number, bad: number) => string
  ingestSentTitle: (n: number) => string
  ingestSentDetail: string
  ingestPushReason: (reason: string) => string
  seenClientsTitle: string
  seenClientsLead: string
  seenClientsEmpty: string
  seenClientsUnsupported: string
  seenClientsConnects: (n: number) => string
  agentBehaviourTitle: string
  agentBehaviourLead: string
  handshake: string
  handshakePlaceholder: string
  handshakePhrase: string
  handshakePhraseHint: string
  handshakePhraseSave: string
  handshakePhraseSaved: string
  /** Preview of the exact phrase agents will say. */
  handshakePhrasePreview: (phrase: string) => string
  handshakePhraseEmpty: string
  handshakePhraseTooShort: string
  handshakeEnabled: string
  handshakeEnabledHint: string
  /** After changing phrase — refresh Connect rules + new Claude session. */
  handshakeRefreshHint: string
  /** Auto milestone checkpoints (checkpoint_session). */
  autoCheckpoint: string
  autoCheckpointEnabled: string
  autoCheckpointEnabledHint: string
  profilePreview: string
  profilePreviewTitle: string
  profilePreviewSubtitle: string
  profilePreviewClose: string
  profilePreviewFooter: string
  profilePreviewSave: string
  profilePreviewSaving: string
  profilePreviewSaved: string
  profilePreviewSaveFailed: string
  profilePreviewSaveTooLong: (max: number) => string
  profilePreviewEditorHint: string
  profilePreviewCopy: string
  profilePreviewCopied: string
  profilePreviewCopyFailed: string
  profilePreviewLoading: string
  profilePreviewProgressVault: string
  profilePreviewProgressNotes: string
  profilePreviewProgressSearch: string
  profilePreviewProgressModel: string
  profilePreviewProgressDone: string
  profilePreviewEmptyVault: string
  profilePreviewEmptyBrain: string
  profilePreviewEmptyKnowledge: string
  /** Mini's page lead: one instruction, not seven client recipes. */
  connectPageLeadMini: string
  connectPageLead: string
  /** Disclosure that holds paths, warnings and other notes. */
  showMore: string
  showLess: string
  connectServerMini: string
  connectAddressLabel: string
  connectTokenLabel: string
  connectTokenPlaceholderMini: string
  connectStatusConnected: string
  connectStatusOffline: string
  connectStatusOther: string
  connectRefresh: string
  connectCountNotes: (n: number) => string
  connectCountSessions: (n: number) => string
  connectCountDocs: (n: number) => string
  connectLocalReady: string
  connectReachable: string
  connectUnreachable: string
  connectTokenRejectedShort: string
  connectAdminNeededShort: string
  agentBrainModeMini: string
  agentBrainModeHintMini: string
  seenClientsUnsupportedShort: string
  connectChecklistTitle: string
  connectStepUrl: string
  connectStepToken: string
  connectStepCopy: string
  connectStepReload: string
  /** Copy-button label; `name` = selected MCP client (Cursor, Antigravity, …). */
  connectCopyForClient: (name: string) => string
  connectTokenPlaceholder: string
  connectTokenRequiredMini: string
  connectTokenRequired: string
  connectOpenDashboard: string
  /** Shown when remote Brain URL is plain HTTP off loopback (F12). */
  connectPlainHttpWarn: string
  connectPartialTitle: string
  connectPartialDetail: string
  connectPartialFix: string
  connectMacNoAppHint: string
  /** Connect → opt-in agent rule (read auto / write on command). Not Desktop auto-capture. */
  agentBrainMode: string
  agentBrainModeHint: string
  agentBrainModeHintMore: string
  agentBrainModeBriefTitle: string
  agentBrainModeBriefCopy: string
  agentBrainModeBriefWrite: string
  agentBrainModeBriefWritten: string
  agentBrainModeBriefWriteFailed: string
  agentBrainModeRuleCopy: string
  agentBrainModeNoPath: string
  agentBrainModeRefreshHint: string
  embeddedBrainNotRunning: string
  embeddedBrainNotRunningLink: string
  settingsTitle: string
  settingsLead: string
  vault: string
  lockVault: string
  knowledgePathOpen: (path: string) => string
  knowledgePathLocked: string
  brainBridge: string
  brainBridgeLead: string
  snapshot: string
  outDir: string
  exportNotes: string
  mcpClients: string
  mcpClientsLead: string
  /**
   * Profile descriptions, by profile id.
   *
   * They used to be read straight off VRAM_PROFILES, which is shared with the
   * main process and therefore English-only. That put two English paragraphs
   * in the middle of an otherwise Polish screen, on the one card the user has
   * to read carefully before downloading several gigabytes.
   */
  profileBlurbs: Record<VramProfileId, string>
  /** Generic MCP setup: one prompt the user pastes into any agent. */
  manualShow: string
  manualHide: string
  manualLead: (outerKey: string) => string
  manualWhen: (id: 'http' | 'server-url' | 'stdio') => string
  manualOuterKeyNote: string
  manualCopy: string
  manualCopied: string
  agentPromptLeadFull: string
  agentPromptCopy: string
  agentPromptCopied: string
  agentPromptSecret: string
  agentPromptShow: string
  agentPromptHide: string
  strategyHybrid: string
  strategySnapshot: string
  strategySnapshotHint: string
  sourceMcpReads: string
  sourceMcpNotConnected: string
  sourceMcpUnreachable: string
  sourceChatsCount: (n: number) => string
  sourceNoChats: string
  /** Cursor tile when state.vscdb is over the parse cap and no transcripts exist. */
  sourceChatsUnreadable: string
  cursorEmptyCaptureTitle: string
  /** Scan proved the database was skipped and no agent transcripts exist. */
  cursorEmptyCaptureDetail: string
  /** A Cursor snapshot sealed 0 chats; the scan flag may be gone after restart. */
  cursorEmptyCaptureUnknown: string
  /** Import was given state.vscdb (or a similar database), which this tab does not parse. */
  cursorEmptyCaptureFile: string
  cursorEmptyCaptureNext: string
  cursorEmptyCaptureAction: string
  detectedOnMachine: string
  notFound: string
  customOverride: string
  resetAutoDetect: string
  snapshots: string
  verifyIntegrity: string
  snapshotsEmpty: string
  snapshotsCount: (n: number) => string
  unlockVaultForSnapshots: string
  moreSnapshots: (n: number) => string
  securityAbout: string
  /** Settings → Bezpieczeństwo: portable unit = whole vault folder, not AppData / vague `.pomnia`. */
  securityPortability: string
  /** Footer under Settings → Bezpieczeństwo; `identity` = `0.1.44 · sha · YYYY-MM-DD HH:mm`. */
  securityAboutCli: (identity: string) => string
  /** Settings → Windows AV — OOB + signing framing; no exclusion checklist in UI. */
  antivirusTitle: string
  antivirusLead: string
  antivirusWhy: string
  antivirusSigningNote: string
  /** Generic open-install-dir utility (not an AV-exclusion affordance). */
  antivirusOpenInstallFolder: string
  /** Settings — Linux unsigned / SHA honesty (replaces Windows AV card). */
  linuxUnsignedTitle: string
  linuxUnsignedLead: string
  previewMode: string
  importTitle: string
  importLead: string
  importPick: string
  importPickBusy: string
  importVaultClosed: string
  importFormats: string
  importSelect: string
  importChatSection: string
  importChatDrop: string
  importChatSealedToast: (added: number, updated: number, skipped: number) => string
  importChatAllDuplicatesDetail: string
  importChatNothingRecognized: string
  importChatFailedToast: string
  importChatConfirmTitle: string
  importChatConfirmSource: (source: string) => string
  importChatConfirmStats: (conversations: number, messages: number) => string
  importChatConfirmTitles: string
  importChatConfirmGenericWarn: string
  importChatConfirmSeal: string
  importChatConfirmCancel: string
  importChatConfirmDedup: (added: number, updated: number, skipped: number) => string
  importDocSection: string
  importDocPick: string
  importDocBusy: string
  importDocFormats: string
  importDocSelect: string
  importDocDrop: string
  importDropFailed: string
  importDropNoPath: string
  importUnsupportedFormat: string
  importDocDuplicateToast: string
  importDocDone: string
  importDocOcrHint: string
  importDocOcrRun: string
  importDocOcrBusy: string
  importDocOcrDoneToast: (pages: number) => string
  importDocOcrFailedToast: string
  importDocBrainOff: string
  importDocQueuedHint: string
  importDocIndexedToast: (chunks: number) => string
  importDocQueuedToast: string
  importDocFailedToast: string
  importDocNotIndexedBadge: string
  importDocIndexedBadge: (chunks: number) => string
  importDocPagesBadge: (n: number) => string
  importDocEncryptedBadge: string
  importDocProgressParse: string
  importDocProgressOcr: string
  importDocProgressIndex: string
  importDocProgressBrainStart: string
  importDocProgressEncrypt: string
  importDocLibraryTitle: string
  importDocLibraryEmpty: string
  importDocLibraryStats: (count: number, size: string) => string
  importDocLibraryFilter: string
  importDocLibraryFilterEmpty: string
  importDocLibrarySort: string
  importDocLibrarySortDate: string
  importDocLibrarySortName: string
  importDocLibrarySortSize: string
  importDocLibraryPending: string
  importDocLibraryIndexed: string
  importDocDeleteAria: (name: string) => string
  importDocDeleteConfirm: (name: string) => string
  importDocDeletedToast: (name: string) => string
  importDocDeleteFailedToast: string
  importProviders: string
  importProviderClaude: string
  importProviderChatgpt: string
  importProviderGemini: string
  importProviderGrok: string
  importLegalNote: string
  brainStateTitle: string
  brainDoctorRun: string
  brainDoctorRunning: string
  brainDoctorTitle: string
  brainDoctorCopy: string
  brainDoctorCopied: string
  brainDoctorCopyFailed: string
  brainDoctorOpenLogs: string
  brainDoctorSummary: (ok: number, warn: number, fail: number) => string
  brainStateLastDistill: (rel: string) => string
  brainStateLoading: string
  brainStateChatsInTools: string
  brainStateDistilled: string
  /** Clarifies the tile counts tool-scan matches, not vault notes. */
  brainStateDistilledHint: string
  brainStateVaultNotes: (n: number) => string
  brainStateBacklog: string
  brainStatePendingNew: (n: number) => string
  brainStateUncountable: string
  brainPipeCollect: string
  brainPipeCollectNote: string
  brainPipeDistill: string
  brainPipeDistillNote: string
  brainPipeIndex: string
  brainPipeIndexNote: string
  brainPipeDeploy: string
  brainPipeDeployNote: string
  cancel: string
  distillEmptyBacklog: string
  distillEmptyBacklogDetail: string
  activityBanner: (state: ActivityState) => string
  flowLiveBadge: (state: ActivityState) => string
  flowFocusBanner: (state: ActivityState) => string
  flowLastMcpBadge: (tool: string) => string
  flowFinaleCaption: string
  flowWaitingCaption: string
  flowMiniStatus: (state: ActivityState) => string
  dashboardActivityNow: (state: ActivityState) => string
  dashboardActivityLast: (relative: string) => string
  dashboardActivityNone: string
  guideFlowReplayHint: string
  healthTitle: string
  healthLead: string
  healthRefresh: string
  healthVault: string
  healthOllama: string
  healthEmbedModel: string
  healthChatModel: string
  healthBrainCore: string
  healthMcp: string
  healthVersions: string
  healthNotice: string
  /** Short status-strip label when Desktop and Brain are not the same release. */
  versionSkewShort: string
  versionSkewPair: (client: string | null, brain: string | null) => string
  /** Full warning. Empty when the assessment is a quiet match. */
  versionSkew: (assessment: VersionSkewAssessment) => string
  healthDeployPath: string
  healthOpenLogs: string
  healthOk: string
  healthFail: string
  healthSkip: string
  healthChecking: string
  navDashboard: string
  navBrowse: string
  navImport: string
  navBrain: string
  navSkills: string
  navConnect: string
  navSettings: string
  navGuide: string
  navNavigate: string
  /** Browse tab — aggregated chats */
  browseLeadLoading: string
  browseLeadEmpty: string
  browseLeadCount: (n: number) => string
  browseSearchPlaceholder: string
  browseFilterAll: string
  browseNoVaultLead: string
  browseLoading: string
  browseNoMatches: string
  browseEmptyYet: string
  browseEmptySource: string
  browseEmptyYetHint: string
  browseEmptySourceHint: string
  browseSelectToRead: string
  browseHits: (n: number) => string
  browseMsgs: (n: number) => string
  browseMessages: (n: number) => string
  sidebarBusyDistill: string
  sidebarBusyImport: string
  sidebarBusyGeneric: string
  lockVaultBtn: string
  vaultLocked: string
  vaultToastCreated: string
  vaultToastCreateFailed: string
  vaultToastUnlocked: string
  vaultToastUnlockFailed: string
  vaultToastLocked: string
  errorBoundaryTitle: string
  errorBoundaryHint: string
  errorBoundaryReload: string
  unexpectedError: string
  guideTitle: string
  guideSubtitle: string
  guideLead: string
  /** Idle FlowDiagram caption — hover hint; not the page lead. */
  flowIdleHoverCaption: string
  guideStep1Title: string
  guideStep1Body: string
  guideStep1Where: string
  guideStep2Title: string
  guideStep2Body: string
  guideStep2Where: string
  guideStep3Title: string
  guideStep3Body: string
  guideStep3Where: string
  guideStep4Title: string
  guideStep4Body: string
  guideStep4Where: string
  guideStep5Title: string
  guideStep5Body: string
  guideStep5Where: string
  guideStepOptionalTitle: string
  guideStepOptionalBody: string
  guideStepOptionalWhere: string
  guideDocsTitle: string
  guideDocsBody: string
  guideDocsWhere: string
  guideOpenTab: string
  guideFlowReplay: string
  guideFlowReplayLast: string
  guideFlowReplayLastNone: string
  guideFlowReplayLastBusy: string
  guideFlowMainLegend: string
  guideFlowDocsLegend: string
  guideFlowOptionalLegend: string
  guideFlowAgentLegend: string
  guideFlowMiniExpand: string
  flowEdgeMemoryReturn: string
  flowAgentLayerSkills: string
  flowAgentLayerSearch: string
  flowNodeAiLabel: string
  flowNodeAiHint: string
  flowNodeAiDisk: string
  flowNodeVaultLabel: string
  /** Short label for floating PiP (~300px) — no wrap. */
  flowNodeVaultLabelPip: string
  flowNodeVaultHint: string
  flowNodeVaultDisk: string
  flowNodeDistillLabel: string
  flowNodeDistillHint: string
  flowNodeDistillDisk: string
  flowNodeNotesLabel: string
  flowNodeNotesHint: string
  flowNodeNotesDisk: string
  flowNodeLibraryLabel: string
  flowNodeLibraryLabelPip: string
  flowNodeLibraryHint: string
  flowNodeLibraryDisk: string
  flowNodeMcpLabel: string
  flowNodeMcpLabelPip: string
  flowNodeMcpHint: string
  flowNodeMcpDisk: string
  flowNodeImportLabel: string
  flowNodeImportHint: string
  flowNodeImportDisk: string
  flowNodeDocsIndexLabel: string
  flowNodeDocsIndexHint: string
  flowNodeDocsIndexDisk: string
  flowNodeDeployLabel: string
  flowNodeDeployHint: string
  flowNodeDeployDisk: string
  helpDontKnowStart: string
  statusStripTitle: string
  /** Dashboard badge when last doctor run had FAIL — links to Brain. */
  statusDoctorFail: string
  statusVault: string
  statusVaultOpen: string
  statusVaultClosed: string
  statusBrain: string
  statusBrainRunning: string
  statusBrainStopped: string
  statusOllama: string
  statusOllamaOk: string
  statusOllamaFail: string
  /** Remote brain: strip must not look like a hard fail for missing local Ollama. */
  statusOllamaOptional: string
  statusBrainRemote: string
  statusChecking: string
  statusLastDistill: string
  statusNoDistill: string
  statusPendingDocs: (n: number) => string
  statusPendingDocsNone: string
  statusDocuments: string
  dashboardTitle: string
  dashboardLead: string
  dashboardRescan: string
  dashboardStatSources: string
  dashboardStatSourcesSub: string
  dashboardStatChats: string
  dashboardStatChatsSub: string
  dashboardStatSnapshots: string
  dashboardStatSnapshotsClosed: string
  dashboardStatSkills: string
  dashboardStatSkillsSub: (own: number, imported: number) => string
  dashboardStatDistilled: string
  dashboardStatDistilledSub: string
  dashboardStatDocs: string
  dashboardStatDocsSub: (size: string, indexed: number) => string
  dashboardStatDocsPending: (n: number) => string
  dashboardStatDocsClosed: string
  skillsPageTitle: string
  skillsPageLead: string
  skillsSectionOwn: string
  skillsSectionImported: string
  skillsOpenFile: string
  skillsOpenFolder: string
  skillsEmptyOwn: string
  skillsEmptyImported: string
  skillsBack: string
  bookSkillTitle: string
  bookSkillLead: string
  bookSkillPick: string
  bookSkillCategory: string
  bookSkillCategoryHint: string
  bookSkillRunning: (phase: string, done: number, total: number) => string
  bookSkillDone: (slug: string, chapters: number) => string
  bookSkillFailed: string
  bookSkillNote: string
  skillsSize: (bytes: number) => string
  dashboardSourcesHeading: string
  dashboardSelectAll: string
  dashboardDeselectAll: string
  dashboardNoSourcesTitle: string
  dashboardNoSourcesDetail: string
  dashboardSourcesSelected: (n: number) => string
  dashboardReadyVault: (name: string) => string
  dashboardOpenVaultHint: string
  dashboardBackupNotePlaceholder: string
  dashboardBackupAndBrain: string
  dashboardBackupOnly: string
  dashboardWorking: string
  dashboardDistilling: string
  dashboardBackupStarting: string
  dashboardNoVaultTitle: string
  dashboardNoVaultDetail: string
  dashboardNothingSelected: string
  dashboardBackupDone: (n: number) => string
  dashboardBackupDoneSkipped: (n: number) => string
  dashboardBackupSkippedHint: string
  dashboardBackupFailed: string
  dashboardNoDistillSourcesTitle: string
  dashboardNoDistillSourcesDetail: string
  dashboardBrainOffTitle: string
  dashboardBrainOffDetail: string
  dashboardBrainStarted: string
  dashboardBrainStartFailed: string
  modePickerTitle: string
  modePickerLead: string
  modePickerFullTitle: string
  modePickerFullBody: string
  modePickerMiniTitle: string
  modePickerMiniBody: string
  modePickerContinue: string
  modeSwitchTitle: string
  modeSwitchLead: string
  modeSwitchFull: string
  modeSwitchMini: string
  modeSwitchHint: string
}

const PL_LABELS: UiLabels = {
  distill: 'Przygotuj pamięć',
  distillBacklog: (n) => `Przygotuj pamięć (${n} nowych)`,
  runPipeline: 'Przemiel wszystko od nowa…',
  redistillEverythingConfirm: (n) =>
    `Przemielisz od nowa ${n} rozmów. Istniejące notatki zostaną nadpisane — to kosztowne i trudne do cofnięcia. Kontynuować?`,
  deployToBrain: 'Wyślij do wyszukiwarki',
  remoteDeployLead: 'To jest dla Brain na serwerze / KVM — lokalnie nie wypełniaj.',
  embedded: 'Lokalnie',
  remote: 'Na serwerze',
  reindex: 'Odśwież indeks',
  reindexCancel: 'Przerwij indeksowanie',
  mcpConnect: 'Podłącz agenta',
  brainPageTitle: 'Pamięć i wyszukiwarka',
  brainPageLead:
    'Przygotuj rozmowy do wyszukiwania i uruchom lokalną wyszukiwarkę — bez serwera w chmurze.',
  brainDistillSelectedHint: (model, profile) =>
    `Destyluje wybrane źródła modelem ${model} (profil ${profile}) i buduje indeks wyszukiwania.`,
  brainAttachExport: 'Dołącz eksport do tego przebiegu…',
  brainAttachExportHint:
    'Przebieg zdestyluje dołączone archiwum (Claude.ai / ChatGPT / Grok / Gemini) zamiast żywych źródeł.',
  quarantineTitle: 'Notatki do przeglądu',
  quarantineLead:
    'Po destylacji słabe notatki lądują w _weak/ (indeksowane) lub _review/ (kwarantanna). Tylko Ty możesz przywrócić do distilled/.',
  quarantineHeader: (count) => `Kwarantanna · ${count}`,
  quarantineWeakToggle: (count) => `${count} słabych (już w indeksie)`,
  quarantineEmpty: 'Brak notatek w kwarantannie.',
  quarantineSearchPlaceholder: 'filtruj po nazwie…',
  quarantineNoMatches: 'Brak notatek pasujących do filtra.',
  quarantineSelectToRead: 'Wybierz notatkę, żeby zobaczyć, dlaczego trafiła do kwarantanny',
  quarantineMetaQuality: 'quality',
  quarantineMetaMsgCount: 'msg_count',
  quarantinePromote: 'Przywróć do distilled/',
  quarantinePromotedToast: (name) => `Przywrócono ${name} do distilled/`,
  quarantinePromoteFailed: 'Nie udało się przywrócić notatki',
  quarantineDelete: 'Kasuj',
  quarantineDeleteConfirm: (name) =>
    `Trwale usunąć „${name}” z kwarantanny? Tej operacji nie da się cofnąć.`,
  quarantineDeletedToast: (name) => `Usunięto ${name}`,
  quarantineDeleteFailed: 'Nie udało się usunąć notatki',
  quarantineDeleteAll: 'Kasuj wszystkie',
  quarantineDeleteAllConfirm: (count) =>
    `Trwale usunąć ${count} ${count === 1 ? 'notatkę' : count < 5 ? 'notatki' : 'notatek'} z _review/ (kwarantanna)? Usuwane są tylko widoczne na liście (filtr). _weak/ pozostaje. Nie da się cofnąć.`,
  quarantineDeletedAllToast: (count) =>
    `Usunięto ${count} ${count === 1 ? 'notatkę' : count < 5 ? 'notatki' : 'notatek'} z _review/`,
  quarantineDeleteAllFailed: 'Nie udało się usunąć notatek z kwarantanny',
  quarantineVaultClosed: 'Otwórz vault, żeby zobaczyć _review / _weak.',
  onboardingFirstRun: 'pierwszy start',
  onboardingSidebarFooter: 'Local-first. Zaszyfrowane. Nic nie wychodzi z dysku bez Twojej zgody.',
  onboardingStepWelcome: 'Witaj',
  onboardingStepStart: 'Start',
  onboardingStepVault: 'Vault',
  onboardingStepBackup: 'Backup',
  onboardingStepEngine: 'Silnik',
  onboardingStepMemory: 'Pamięć',
  onboardingStepConnect: 'Connect',
  onboardingStepReady: 'Gotowe',
  onboardingWelcomeTitle: 'Twoja pamięć AI\nw jednym miejscu',
  onboardingWelcomeLeadSimple:
    'Vault → backup rozmów → lokalna wyszukiwarka → agent. Bez żargonu, bez serwera w chmurze.',
  onboardingWelcomeLeadFull:
    'Pomnia zamienia rozproszone rozmowy z asystentami w jedną zaszyfrowaną, przeszukiwalną pamięć — i oddaje ją każdemu AI, z którym pracujesz.',
  onboardingWelcomeCtaSimple: 'Zaczynamy',
  onboardingWelcomeCtaFull: 'Konfiguracja w 2 minuty',
  onboardingValueCollectTitle: 'Zbieraj',
  onboardingValueCollectText:
    'Każdy czat z Claude Code, Cursor, Antigravity i innych — w jednym miejscu.',
  onboardingValueEncryptTitle: 'Szyfruj',
  onboardingValueEncryptText: 'Vault AES-256-GCM na Twoim dysku. Twoje prompty należą tylko do Ciebie.',
  onboardingValueRecallTitle: 'Przywołuj',
  onboardingValueRecallText: 'Oddaj kontekst dowolnemu AI przez MCP — agenci, którzy Cię pamiętają.',
  onboardingVaultTitle: 'Utwórz vault',
  onboardingVaultLead: 'Wybierz miejsce i hasło. Hasła nie da się odzyskać.',
  onboardingVaultLeadHint:
    'Jeden folder trzyma wszystko — np. C:\\Vault albo ~/Vault, nazwa dowolna. Przenosisz go tak: skopiuj cały folder, potem Otwórz vault i podaj hasło.',
  onboardingVaultCreateTab: 'Nowy vault',
  onboardingVaultOpenTab: 'Mam już folder',
  onboardingVaultNewFolder: 'Nowy folder vaultu',
  onboardingVaultFolder: 'Folder vaultu',
  onboardingVaultCreateContinue: 'Utwórz i dalej',
  onboardingVaultUnlockContinue: 'Odblokuj i dalej',
  onboardingPassphrase: 'Hasło',
  onboardingConfirmPass: 'Potwierdź',
  onboardingPassMismatch: 'Hasła się nie zgadzają.',
  onboardingVaultCryptoHint:
    'AES-256-GCM · scrypt · hasło nigdy nie jest zapisywane. Utrata hasła = brak odzyskania vaultu.',
  onboardingEnterApp: 'Wejdź do Pomnia',
  onboardingBackupTitle: 'Zrób backup czatów',
  onboardingBackupLead:
    'Automatycznie zaznaczamy asystentów znalezionych na tym komputerze. Jeden klik zapisuje je do vaultu.',
  onboardingBackupScanning: 'Szukam Claude Code, Cursor, Antigravity…',
  onboardingBackupNone:
    'Nie wykryto asystentów. Zainstaluj Cursor lub Claude Code, potem zrób backup z Dashboardu — albo pomiń na razie.',
  onboardingBackupChats: (n) => `${n} czatów`,
  onboardingBackupBackingUp: 'Backupuję…',
  onboardingBackupSkip: 'Pomiń — backup później z Dashboardu',
  onboardingBackupNow: 'Backup teraz',
  onboardingEngineTitle: 'Jak ma działać Brain?',
  onboardingEngineLead: 'Gdzie ma liczyć wyszukiwarka: na tym komputerze czy na serwerze.',
  onboardingEngineLeadHint:
    'Lokalnie: wbudowana wyszukiwarka + Ollama na tym PC (embed i destylacja). Zdalnie (np. Pomnia na Linuxie): search/MCP na serwerze, lokalna Ollama niepotrzebna.',
  onboardingEngineLocal: 'Lokalnie (embedded)',
  onboardingEngineLocalHint: (url) => `Jeden .exe, MCP na ${url} — bez zdalnego serwera, bez tokena.`,
  onboardingEngineRemote: 'Zdalny master',
  onboardingEngineRemoteHint: 'Serwer Brain w LAN (search/MCP). Ollama na tym PC niepotrzebna do wyszukiwania.',
  onboardingEngineMasterUrl: 'URL Master MCP',
  onboardingEngineTestConn: 'Test połączenia',
  onboardingEngineRemoteOk: 'Serwer odpowiada — brain-core',
  onboardingEngineRemoteFail: 'Brak połączenia — sprawdź URL i sieć',
  onboardingEngineRemoteWrongEngine: (engine) =>
    `Coś odpowiada, ale to ${engine}. Ten adres poda agentom inną pamięć niż ta aplikacja.`,
  onboardingEngineRemoteUntested: 'Przetestuj połączenie — inaczej agenci mogą nie zobaczyć nic.',
  settingsEngineNow: (where) => `Silnik pamięci: ${where}`,
  settingsEngineLocal: 'lokalny, w tej aplikacji',
  settingsEngineRemote: 'zdalny serwer',
  settingsEngineWhereToSwitch: 'Przełączysz w zakładce Podłącz — bez reinstalacji.',
  vaultReplicaTitle: 'Replikacja vaultu',
  vaultReplicaBadge: 'ten komputer jest właścicielem',
  vaultReplicaLead:
    'Wymienia z serwerem w obie strony: najpierw pobiera to, czego tu nie ma, potem wysyła to, czego nie ma tam. Nic nie kasuje po żadnej stronie — brakujące pliki są wypisywane, nie usuwane. Blobów i snapshotów nie rusza.',
  vaultReplicaAction: 'Zsynchronizuj z serwerem',
  vaultReplicaFailed: 'Replikacja nieudana',
  vaultReplicaUrl: 'Adres repliki',
  vaultReplicaLegacyToken:
    'Zapisany token admina jest używany do zapisu (synchronizacja, zachowanie serwera). Pole wyżej to token agenta do konfiguracji MCP. Usuń zapisany token tylko wtedy, gdy serwer go odrzuca — wtedy te akcje wrócą do pola wyżej.',
  vaultReplicaTokenSaved: 'Token repliki zapisany',
  vaultReplicaTokenSaveAction: 'Zapisz token',
  vaultReplicaTokenClearAction: 'Usuń',
  vaultReplicaTokenCleared: 'Token repliki usunięty',
  vaultReplicaAuto: 'Wysyłaj automatycznie po destylacji',
  vaultReplicaAutoHint:
    'Nieudana próba nie zniknie po cichu — wynik jest zawsze zapisany i widoczny niżej.',
  vaultReplicaTokenOwn: 'Synchronizacja używa zapisanego tokena admina.',
  vaultReplicaTokenBorrowed:
    'Brak własnego tokena repliki — wysyłka użyje tokena Connect, który jest tokenem agenta ' +
    'i nie ma prawa zapisu. Serwer odrzuci ją z błędem o roli admina. Nie podnoś roli tokena ' +
    'Connect: trafia do configów wszystkich klientów MCP. Wpisz osobny token admina tutaj.',
  vaultReplicaLast: 'Ostatnia replikacja:',
  vaultReplicaLastOk: (u, n) => `wysłano ${u}, bez zmian ${n}`,
  vaultReplicaNoUrl: 'Najpierw podaj adres repliki.',
  updateIdle: 'Pomnia sprawdza wydania i mówi, gdy jest nowsze — nigdy nie instaluje nic sama.',
  updateAvailable: (latest) =>
    `Jest nowsza wersja: ${latest}. Pobierzesz ją z GitHuba — instalacja zawsze ręczna.`,
  updateUnreachable: (detail) => `Nie udało się sprawdzić: ${detail}`,
  updateCurrent: 'Masz najnowszą wersję.',
  updateCheckNow: 'Sprawdź aktualizacje',
  updateDownload: 'Pobierz',
  updateNoConnection: 'brak połączenia',
  updateLinuxHint:
    'Linux: brak auto-instalatora. Pobierz nowe .AppImage lub .deb z Releases, nadpisz stary plik (AppImage) albo zainstaluj deb ponownie. Vault i ~/.config/Pomnia zostają.',
  dataLocationsTitle: 'Gdzie leżą dane',
  dataLocationsLeadMini:
    'Mini trzyma tu tylko ustawienia, logi i pliki czekające na wysyłkę. Vault i indeks wyszukiwania są na serwerze, do którego pytają agenci.',
  dataLocationsWipeMini:
    'Skasowanie tego katalogu usuwa ustawienia i token. Pamięci nie rusza — ta leży na serwerze.',
  dataLocationsLead:
    'Vault to folder, który wybierasz. Indeks wyszukiwania i ustawienia to osobny katalog aplikacji (jak AppData na Windows).',
  dataLocationsUserData: 'Dane aplikacji',
  dataLocationsIndex: 'Indeks wyszukiwania (library.db)',
  dataLocationsLogs: 'Logi',
  dataLocationsVault: 'Folder vaultu',
  dataLocationsVaultLocked: 'Vault zablokowany — odblokuj, żeby zobaczyć ścieżkę.',
  dataLocationsPlaintext:
    'Indeks (chunki + embeddingi) jest plaintext na dysku — hasło vaultu chroni bloby w folderze vaultu, nie library.db.',
  dataLocationsWipe:
    'Odinstalowanie nie kasuje vaultu. Żeby wyczyścić indeks/ustawienia: usuń katalog danych aplikacji. Folder vaultu kasujesz osobno, jeśli chcesz.',
  dataLocationsOpenUserData: 'Otwórz folder danych',
  dataLocationsOpenBrain: 'Otwórz folder indeksu',
  dataLocationsOwnership:
    'Właściciel vaultu = Ty (folder na dysku). Desktop i brain-core server nie mogą pisać do tego samego folderu naraz — zatrzymaj jeden, potem przejmij (Otwórz vault / --vault-root).',
  dataLocationsInstallForm: (form) => `Forma instalacji: ${form}`,
  clientWired: 'Połączony',
  clientUnreachable: 'Nie odpowiada',
  clientPartial: 'Niepełny',
  clientConfigError: 'Błąd config',
  clientNone: 'Brak',
  tokenSavedDetail: 'Zapisany w polu — snippet odświeży się automatycznie.',
  tokenCreateFailed: 'Nie udało się utworzyć tokena',
  tokenCreateFailedDetail: (msg) => `${msg} — otwórz dashboard Brain pod adresem serwera i wklej token ręcznie.`,
  snippetBuildFailed: 'Nie udało się zbudować snippeta',
  copyFailed: 'Nie udało się skopiować',
  copied: 'Skopiowano',
  copyEmpty: 'Plik jest pusty — nie ma czego skopiować',
  copiedChars: (n) => `${n} znaków — wklej agentowi`,
  skillLeftBehindFiles: (files) => {
    const shown = files.slice(0, 8).join(', ')
    const rest = files.length > 8 ? ` (i jeszcze ${files.length - 8})` : ''
    return (
      `---\n` +
      `Uwaga dla agenta: ten skill odwołuje się do plików, których nie ma w tej wklejce — ` +
      `${shown}${rest}. Nie zgaduj, co w nich jest; jeśli są potrzebne, poproś o nie.`
    )
  },
  statusCheckFailed: 'Nie udało się sprawdzić statusu',
  embeddedSnippetHint: 'Snippety wskazują na localhost — jeden serwer MCP, bez tokena.',
  urlChangeHint: 'Zmiana URL/tokena odświeża snippet automatycznie.',
  snippetFilePath: 'ścieżka pliku',
  snippetWholeFile: 'pełny plik',
  snippetPasteWhole: 'Wklej jako całą zawartość pliku.',
  snippetCreateOverwrite: 'Utwórz / nadpisz: ',
  snippetRulePath: 'ścieżka reguły',
  healthVaultAction: 'Otwórz lub utwórz vault',
  healthOllamaMissing: 'Ollama niedostępne — zainstaluj i uruchom ollama.com',
  healthOllamaUnreachable: (url) => `Ollama nie odpowiada pod ${url} — to nie jest brak lokalnej instalacji`,
  healthOllamaOptionalRemote: (url) =>
    `Opcjonalne przy zdalnym Brain — search idzie na serwerze. Do destylacji ustaw URL Ollama (np. ${url}).`,
  healthOllamaDistillHint: 'Do destylacji: ustaw URL Ollama na serwer :11434 (search nie wymaga lokalnej instalacji).',
  healthCoreAction: 'Uruchom w zakładce Brain',
  healthMcpUnreachable: 'Brain MCP nieosiągalny',
  vaultIntegrityOk: 'Integralność vaultu OK',
  vaultIntegrityErrors: (n) => `${n} błąd(ów) integralności`,
  vaultIntegrityChecked: (n) => `Sprawdzono ${n} zaszyfrowanych blobów`,
  exportNoNotes: 'Nie wyeksportowano żadnej notatki',
  exportOk: (n) => `Wyeksportowano ${n} notatek`,
  exportFailed: 'Eksport nieudany',
  exportSnapshotEmptyDetail: (dir) => `Snapshot nie zawiera notatek · ${dir}`,
  healthDeployNotSet: 'Nie skonfigurowano (opcjonalnie)',
  tokenCreatedTitle: (name) => `Token: ${name}`,
  showClientInConnect: (name) => `Pokaż ${name} w Connect`,
  brainReadOnly: 'tylko odczyt',
  brainReadOnlyBy: (owner) => `tylko odczyt — vault trzyma ${owner}`,
  brainStoppedStartInTab: 'lokalny brain zatrzymany — uruchom w zakładce Brain',
  snippetLocalModeHint: 'Tryb lokalny: jeden serwer pomnia na /mcp — bez Bearer tokena.',
  snippetRemoteBrainCoreHint:
    'Remote brain-core: jeden serwer `pomnia` → /mcp + Bearer — nie stare 3×SSE.',
  onboardingEngineLooking: 'Szukam Ollama na tym komputerze…',
  onboardingEngineLookingAt: (url) => `Sprawdzam Ollama pod ${url}…`,
  onboardingEngineRunning: 'Ollama działa',
  onboardingEngineMoreModels: (n) => `+${n} więcej`,
  onboardingEngineEmbedHint: (model) =>
    `Model embeddingów: ${model} (~0,3 GB) — lokalne wyszukiwanie semantyczne.`,
  onboardingEngineDistillHint: (model, size) =>
    `Model destylacji: ${model}${size ? ` (${size})` : ''} — skraca rozmowy do notatek.`,
  onboardingEngineModelsNeeded: 'Potrzebne modele Ollama',
  onboardingEngineEmbedMissing: (cmd) =>
    `Brak modelu embeddingów — pobierz poniżej (albo w terminalu: ${cmd}).`,
  onboardingEngineDistillMissing: (cmd, size) =>
    `Brak modelu destylacji — pobierz poniżej (albo: ${cmd}${size ? `, ok. ${size}` : ''}). Bez niego destylacja się nie zacznie. Wyszukiwanie działa dalej.`,
  onboardingEnginePullBtn: 'Pobierz w Pomni',
  onboardingEngineCancelPull: 'Anuluj',
  onboardingEngineNotFound: 'Nie znaleziono Ollama',
  onboardingEngineUnreachable: 'Ollama pod tym URL nie odpowiada',
  onboardingEngineUnreachableDetail: (url) =>
    `Skonfigurowany adres ${url} nie odpowiada. Lokalna instalacja (Homebrew / ollama.com) nie jest potrzebna — uruchom demona na tym hoście i zezwól Pomni na sieć lokalną.`,
  onboardingEngineOllamaUrl: 'URL Ollama',
  onboardingEngineInstall1: 'Pobierz z ollama.com/download i zainstaluj (~2 min).',
  onboardingEngineInstall2:
    'Po instalacji wróć tutaj — modele pobierzesz przyciskiem w aplikacji (albo: ollama pull nomic-embed-text && ollama pull llama3.1:8b).',
  onboardingEngineInstall3: 'Wróć i sprawdź ponownie.',
  onboardingEngineRecheck: 'Sprawdź ponownie',
  onboardingEngineRemoteOllamaOptional:
    'Search/MCP: serwer Brain (ma własne Ollama lub fastembed). Destylacja w Desktop nadal potrzebuje URL Ollama — domyślnie ten sam host :11434; lokalna instalacja nie jest wymagana, dopóki nie destylujesz.',
  onboardingEngineSkip: 'Pomiń — wybierz później w Connect',
  distillPreflightTitle: 'Destylacja czeka na Ollamę',
  distillPreflightLead:
    'Kolejka stoi, dopóki poniższe punkty nie są zielone. Nic nie zostało oznaczone jako przerobione.',
  distillPreflightChecking: 'Sprawdzam Ollamę…',
  distillPreflightOllamaOk: (url) => `Ollama odpowiada (${url})`,
  distillPreflightOllamaDownLocal: 'Ollama nie działa na tym komputerze.',
  distillPreflightOllamaDownRemote: (url) =>
    `Ollama nie odpowiada pod ${url}. Uruchom demona na tym hoście — lokalna instalacja nie jest potrzebna.`,
  distillPreflightInstallLink: 'Pobierz Ollama',
  distillPreflightEmbedOk: (model) => `Model embeddingów jest: ${model}`,
  distillPreflightEmbedMissing: (cmd) => `Brak modelu embeddingów. Pobierz w Pomni albo w terminalu: ${cmd}`,
  distillPreflightDistillOk: (model) => `Model destylacji jest: ${model}`,
  distillPreflightDistillMissing: (cmd, size) =>
    `Brak modelu destylacji. Pobierz w Pomni albo: ${cmd}${size ? ` (ok. ${size})` : ''}`,
  distillPreflightDismiss: 'Nie teraz',
  distillPreflightContinue: 'Destyluj',
  distillPreflightRecheck: 'Sprawdź ponownie',
  onboardingReadyDistillLead:
    'Zanim wejdziesz: destylacja nie wystartuje, dopóki Ollama i modele poniżej nie są na miejscu.',
  onboardingReadyEnterWithoutDistill: 'Wejdź bez destylacji',
  onboardingContinue: 'Dalej',
  onboardingSimpleBrainTitle: 'Uruchom lokalną wyszukiwarkę',
  onboardingSimpleBrainLead:
    'Mała wyszukiwarka na tym komputerze — agent może pytać Twoją pamięć bez zdalnego serwera.',
  onboardingSimpleBrainChecking: 'Sprawdzam lokalną wyszukiwarkę…',
  onboardingSimpleBrainRunning: 'Lokalna wyszukiwarka działa',
  onboardingSimpleBrainReady: 'Gotowe do startu',
  onboardingSimpleBrainReadyDetail: (url) => `Jeden klik uruchamia lokalny MCP na ${url}.`,
  onboardingSimpleBrainSkip: 'Pomiń — uruchom później w Brain',
  onboardingSimpleBrainStart: 'Start i dalej',
  onboardingConnectTitle: 'Podłącz agenta',
  onboardingConnectLead:
    'Skopiuj konfigurację MCP i wklej u klienta — Pomnia przepisuje tylko blok `pomnia` na Brain tej aplikacji.',
  onboardingConnectCopied: 'Skopiowano',
  onboardingConnectCopy: 'Kopiuj config',
  onboardingConnectSkip: 'Pomiń — podepnij klientów później w Connect',
  onboardingReadyTitle: 'Gotowe',
  onboardingReadyLeadDone: 'Vault, backup i wyszukiwarka są gotowe. Agent może teraz przeszukiwać Twoją pamięć.',
  onboardingReadyLeadPartial: 'Uruchom pierwszy backup z Dashboardu — reszta jest podłączona.',
  onboardingReadyVault: 'Zaszyfrowany vault',
  onboardingReadyBackup: 'Pierwszy backup',
  onboardingReadySearch: 'Lokalna wyszukiwarka',
  onboardingReadyRemote: 'Zdalny serwer Brain',
  onboardingReadyMcp: 'Konfiguracja MCP agenta',
  onboardingReadyMcpFirst: 'Pierwszy klient MCP',
  onboardingSkipForNow: 'Pomiń na razie',
  onboardingBack: 'Wstecz',
  embeddedBrain: 'Lokalna wyszukiwarka',
  embeddedBrainStart: 'Start',
  embeddedBrainStop: 'Stop',
  embeddedBrainStoppedToast: 'Lokalna wyszukiwarka zatrzymana',
  toastModelReady: 'Model gotowy',
  toastModelStillMissing: (model) =>
    `Pobieranie zakończyło się bez błędu, ale Ollama nadal nie widzi „${model}". Sprawdź: ollama list`,
  toastPullFailed: 'Pobieranie nieudane',
  toastLocalIndexRefreshed: 'Lokalny indeks odświeżony',
  toastReindexFailed: 'Reindeksacja nieudana',
  toastSearchFailed: 'Wyszukiwanie nieudane',
  toastDeployed: 'Wysłano',
  toastDeployPartial: 'Wysłano częściowo',
  toastDeployFailed: 'Deploy nieudany',
  embeddedBrainStartBeforeConnect: 'i naciśnij Start, zanim klienci będą mogli się połączyć.',
  mintTokenBtn: 'Nowy token',
  connectYourClients: 'Twoi klienci MCP',
  connectClientsConnected: (connected, total) => `${connected}/${total} połączonych`,
  connectDetectingClients: 'wykrywam klientów…',
  connectNoClientsDetected: 'Nie wykryto klientów MCP na tej maszynie.',
  connectNoClientsHintPrefix: 'Wybierz te, których używasz w',
  connectNoClientsHintLink: 'Ustawienia → Klienci MCP',
  connectNoClientsHintSuffix: ', żeby je skonfigurować.',
  connectSnippetOpenFile: 'Otwórz lub utwórz plik:',
  connectSnippetChooseMode: 'Wybierz tryb, skopiuj config i wklej:',
  connectSnippetNewFile: 'Nowy / pusty plik',
  connectSnippetMerge: 'Merge do istniejącego',
  connectCopyAction: 'Kopiuj',
  connectMergeKeysHint: (mcpKey) => `Dodaj te klucze do obiektu "${mcpKey}".`,
  guideAltPath: 'Osobna ścieżka',
  pendingIndexesWaiting: (n) => `${n} indeksów czeka`,
  healthModelMissing: (pullCmd) => `Brak modelu — ${pullCmd}`,
  snapshotEmptyOption: '— brak —',
  snapshotChatsOption: (label, chats, shortId) => `${label} · ${chats} czatów · ${shortId}`,
  snapshotFilesBytes: (files, bytes) => `${files} plików · ${bytes}`,
  securityAesBullet: 'AES-256-GCM — szyfrowanie uwierzytelnione, losowy IV na blob.',
  securityScryptBullet: 'scrypt (N=2¹⁷) — pochodna klucza z hasła.',
  securityContentAddressedBullet: 'Content-addressed blob store — identyczne pliki trzymane raz.',
  brainEmbedModelShared: 'Model embeddingów (wspólny)',
  brainDashboardUrlLabel: 'URL dashboardu',
  brainDistilledFolderLabel: 'Folder distilled (opcjonalnie SMB)',
  brainSearchPlaceholder: 'zapytaj o coś, o czym już rozmawiałeś…',
  brainSearchButton: 'Szukaj',
  brainSearchEmpty:
    'Brak trafień. Indeks obejmuje tylko zdestylowane notatki — najpierw uruchom pipeline powyżej.',
  brainAdvancedDistillTitle: 'Zaawansowane · destylacja na tym hoście',
  brainAdvancedOllamaNeed: 'opcjonalne — wymaga lokalnej Ollamy',
  brainOllamaDistillTitle: 'Ollama do destylacji',
  brainOllamaDistillLead:
    'Zdalny Brain obsługuje search/MCP. Tu ustawiasz URL Ollama tylko pod destylację — domyślnie ten sam host co Master :11434. Bez lokalnej instalacji, dopóki nie destylujesz.',
  brainOllamaProfileLead: 'Profil pod Twoje GPU — wybiera model destylacji. Brakujące pobierzesz tutaj.',
  brainOllamaDistillOfflineHint:
    'Brak Ollama pod tym URL — search nadal działa przez zdalny Brain. Przed destylacją wskaż Ollama na serwerze (:11434) albo lokalną.',
  brainEmbeddedProcessHint:
    'Uruchamia brain-core jako proces potomny — klienci MCP na tej maszynie (Claude Code, Cursor, Antigravity…) dostają search_library / save_conversation z 127.0.0.1 bez serwera. Destylacja odświeża indeks automatycznie.',
  vaultGateTitle: 'Pomnia Vault',
  vaultGateLead: 'Pamięć AI w folderze vaultu — zaszyfrowana, przenośna, Twoja.',
  vaultGateUnlockTab: 'Odblokuj',
  vaultGateCreateTab: 'Utwórz',
  vaultGateName: 'Nazwa vaultu',
  vaultGateDefaultName: 'Mój vault',
  vaultGateCreateSubmit: 'Utwórz zaszyfrowany vault',
  vaultGateUnlockSubmit: 'Odblokuj vault',
  vaultPathPlaceholder: 'C:\\Vault',
  brainServer: 'Serwer Brain',
  searchKnowledge: 'Szukaj w swojej pamięci',
  advanced: 'Zaawansowane',
  simpleMode: 'Tryb prosty',
  simpleModeHint:
    'Ukrywa serwer zdalny, deploy i ustawienia GPU. Wystarczy vault → backup → wyszukiwarka → agent.',
  systemTray: 'Zasobnik systemowy',
  closeToTray: 'Zamknij do zasobnika',
  closeToTrayHint:
    'Przycisk X chowa aplikację do traya zamiast kończyć proces. Gdy działa lokalna wyszukiwarka — zawsze.',
  minimizeToTray: 'Minimalizuj do zasobnika',
  minimizeToTrayHint: 'Przycisk minimalizacji chowa okno do traya zamiast paska zadań.',
  openAtLogin: 'Uruchom przy logowaniu',
  openAtLoginHint: 'Pomnia startuje automatycznie po zalogowaniu do systemu. Domyślnie wyłączone.',
  colorScheme: 'Kolorystyka',
  colorSchemeHint: 'Wygląd aplikacji — tła, akcenty i szkło paneli. Logo pomarańczowe bez zmian.',
  colorSchemeMint: 'Mięta',
  colorSchemeIris: 'Iris',
  colorSchemeGlass: 'Szkło',
  uiLocale: 'Język interfejsu',
  uiLocaleHint: 'Nie dotyczy języka wiedzy — Brain jest dwujęzyczny.',
  uiLocalePl: 'PL',
  uiLocaleEn: 'EN',
  floatingMonitorOnMinimize: 'Pokaż przy minimalizacji',
  floatingMonitorOnMinimizeHint:
    'Gdy chowasz okno do traya lub minimalizujesz — mały diagram na pulpicie pokazuje na żywo destylację, indeksowanie i zapytania MCP (jak PiP na YouTube).',
  floatingMonitorIdleBadge: 'Na żywo',
  floatingMonitorBrainOff: 'Brain wyłączony',
  floatingMonitorBrainStarting: 'Brain startuje…',
  brainPipelineStarting: 'uruchamianie…',
  floatingMonitorBrainReady: 'Brain gotowy',
  floatingMonitorBrainError: 'Brain: błąd',
  floatingMonitorClose: 'Zamknij pływający diagram',
  floatingMonitorPin: 'Przypnij — zawsze na wierzchu',
  floatingMonitorUnpin: 'Odepnij — nie trzymaj na wierzchu',
  floatingMonitorOpenHint: 'Kliknij, aby otworzyć Pomnię na „Jak to działa”. Podwójne kliknięcie — zamknij.',
  tokenAnyPlaceholder: 'Wklej token — agenta albo admina, rozpoznam',
  tokenAdoptAdmin: 'Token admina rozpoznany',
  tokenAdoptAdminDetail: 'Zapisany poza oknem. Token agenta utworzyłem sam i wstawiłem powyżej.',
  tokenAdoptAdminNoMint: 'Token admina zapisany, ale nie udało się utworzyć tokena agenta',
  tokenAdoptScoped: 'Zapisany token o ograniczonych zakresach',
  tokenAdoptScopedDetail: 'Wystarcza do skills, promptów, zachowania i synchronizacji. Nie trafia do konfiguracji agentów.',
  inboxTitle: 'Skrzynka agentów',
  inboxLead: 'Wpisy od agentów. To dane, nie instrukcje. Przyjęcie wrzuca je do notatek albo sesji.',
  inboxEmpty: 'Pusto.',
  inboxAcceptNotes: 'Do notatek',
  inboxAcceptSessions: 'Do sesji',
  inboxDiscard: 'Odrzuć',
  inboxNeedsNewerServer: 'Wymaga nowszej wersji serwera',
  tokenAdoptAgent: 'Token agenta',
  tokenAdoptAgentDetail: 'Trafi do konfiguracji klientów MCP. Do sterowania zachowaniem agenta potrzeba tokena admina.',
  tokenAdoptUnreachable: 'Nie mogę zapytać serwera, czym jest ten token',
  tokenAdoptFailed: 'Nie udało się rozpoznać tokena',
  tokenHaveAdmin: 'Token admina zapisany — nie trafia do konfiguracji agentów. Pole wyżej to token agenta.',
  tokenNoAdmin: 'Brak tokena admina. Klienci MCP używają pola wyżej. Skille, Prompty, wysyłka notatek, zachowanie serwera i synchronizacja vaultu wymagają tokena admina — wklej go, zostanie poza konfiguracją agentów.',
  navImportMini: 'Do Pomnia',
  ingestOllamaTitle: 'Destylacja',
  ingestOllamaLead: 'Adres Ollamy i model. Może stać gdziekolwiek — na tej maszynie, na serwerze, w sieci.',
  ingestOllamaHint:
    'Bez Ollamy rozmowy trafią jako surowe transkrypty. Dokumenty i tak nie wymagają modelu.',
  ingestOllamaChecking: 'sprawdzam…',
  ingestOllamaUnreachable: 'Ollama nieosiągalna — rozmowy pójdą surowe',
  ingestOllamaReady: (model) => `gotowe: ${model}`,
  ingestOllamaModelMissing: (model) => `brak modelu ${model}`,
  ingestModelPull: 'Pobierz model',
  ingestModelPulled: (model) => `Model ${model} pobrany`,
  ingestModelPullFailed: 'Nie udało się pobrać modelu',
  ingestRawTitle: 'Rozmowy zapisane jako transkrypty',
  ingestRawDetail:
    'Bez działającej Ollamy nie ma z czego zrobić notatki. Materiał jest w środku, ale surowy.',
  ingestDropNow: 'Upuść tutaj.',
  ingestBytes: (bytes) => formatBytes(bytes, 'pl'),
  ingestEta: (seconds) => `ok. ${formatDuration(seconds)}`,
  ingestEtaUnknown: 'czas nieznany — pierwsza wysyłka go zmierzy',
  ingestModelCustom: 'własny',
  ingestPushResult: (uploaded, unchanged, failed) =>
    `Wysłano ${plCount(uploaded, 'notatkę', 'notatki', 'notatek')}` +
    (unchanged ? `, ${unchanged} bez zmian` : '') +
    (failed ? `, ${plCount(failed, 'nieudana', 'nieudane', 'nieudanych')}` : '') +
    '. Serwer nic nie skasował.',
  ingestOcrLimit: 'stron:',
  ingestOcrProgress: (done, total, file) =>
    `OCR ${done}/${total} str. — ${file} (ok. 4 s na stronę)`,
  ingestOcr: 'Skany czytane przez OCR',
  ingestOcrHint:
    'Skan nie ma warstwy tekstowej, więc bez OCR nie da nic. Czytany jest cały dokument, ok. 4 s na stronę; strony bez tekstu są odrzucane. 0 = bez limitu.',
  skillsTitle: 'Skille',
  skillsLead: 'Te, które leżą na serwerze. Podgląd i edycja — bez vaultu na tej maszynie.',
  skillsRefresh: 'Odśwież',
  skillsEmpty: 'Serwer nie ma skilli.',
  skillsCount: (n) => `${plCount(n, 'skill', 'skille', 'skilli')} na serwerze.`,
  skillsKind: (kind) => (kind === 'brain' ? 'workflow' : kind === 'cli' ? 'ekspertyza' : 'plik'),
  skillsBackToList: 'Wróć do listy',
  skillsSave: 'Zapisz na serwer',
  skillsSaveLocal: 'Zapisz w vaulcie',
  skillsSaveFailed: 'Nie udało się zapisać',
  skillsSaved: (name) => `Zapisano: ${name}`,
  skillsSavedUnchanged: 'Bez zmian — treść była identyczna',
  skillsSavedDetail: 'Agenci zobaczą to przy następnym odczycie.',
  skillsDirty: 'Niezapisane zmiany.',
  skillsSavedHint: 'Zapisane.',
  editorLoading: 'Wczytuję treść…',
  skillsRemoteReason: (code) =>
    code === 'no-target'
      ? 'Brak adresu serwera — uzupełnij w zakładce Podłącz'
      : code === 'no-token'
        ? 'Potrzebny token admina — token agenta nie ma prawa czytać plików vaultu'
        : code === 'unauthorized'
          ? 'Serwer odrzucił token (401). Został unieważniony, wygasł albo to token agenta, nie admina — wklej nowy w Ustawieniach.'
          : code === 'server-too-old'
            ? 'Serwer nie zna tego adresu — potrzebny brain-core 0.1.80 lub nowszy'
            : code === 'unsafe-path'
              ? 'Odrzucona ścieżka — wychodzi poza katalog skilli'
              : code === 'not-found'
                ? 'Nie ma takiego pliku na serwerze'
                : code === 'conflict'
                  ? 'Taki prompt już jest — otwórz istniejący, zamiast zapisywać pusty szablon.'
                  : 'Serwer nie odpowiedział',
  skillsOwnHeading: 'Twoje',
  skillsPacksHeading: 'Pakiety',
  skillsCategoryCount: (n) => plCount(n, 'skill', 'skille', 'skilli'),
  skillsSearchPlaceholder: 'Szukaj po nazwie i opisie…',
  skillsShowing: (shown, total) => `Widać ${shown} z ${total}.`,
  skillsNoMatch: 'Nic nie pasuje.',
  skillsShowMore: 'Pokaż więcej',
  skillsBackToCategories: 'Wszystkie kategorie',
  promptsTitle: 'Prompty',
  promptsLead: 'Biblioteka na serwerze. Klik kopiuje odwołanie — agent z Pomnią pobierze treść i wstawi argumenty. „Kopiuj treść” to sam tekst, dla agenta bez Pomni.',
  promptsLeadLocal: 'Biblioteka w vaulcie: vault/prompts/. Klik kopiuje odwołanie — agent z Pomnią pobierze treść i wstawi argumenty. „Kopiuj treść” to sam tekst, dla agenta bez Pomni.',
  promptsRefresh: 'Odśwież',
  promptsEmpty: 'Pusto. Dodaj pierwszy prompt — plik .md z opisem i treścią.',
  promptsCount: (n) => `${plCount(n, 'prompt', 'prompty', 'promptów')} w bibliotece.`,
  promptsArgsLabel: 'Argumenty:',
  promptsNoArgs: 'bez argumentów',
  promptsRequiredMark: 'wymagany',
  promptsNewName: 'nazwa-nowego-promptu',
  promptsCreate: 'Dodaj prompt',
  promptsCreated: (name) => `Utworzono: ${name}`,
  promptsSaved: (name) => `Zapisano: ${name}`,
  promptsNameBad: 'Nazwa: litery, cyfry, kropka, myślnik i podkreślenie. Bez ukośników i bez .md.',
  promptsAlreadyExists: (name) =>
    `„${name}” już jest w bibliotece. Nowy pusty szablon by go nadpisał.`,
  promptsOpenExisting: 'Otwórz istniejący',
  promptsOpenFile: 'Otwórz plik',
  promptsOpenFolder: 'Otwórz katalog',
  promptsHowItReaches: 'Treść {{w klamrach}} to argument. Wymagany bez wartości = błąd, opcjonalny zostaje widoczny.',
  tokenStatusChecking: 'Sprawdzam token…',
  tokenStatusOk: 'Serwer przyjmuje token admina.',
  tokenStatusRejected: 'To nie jest token admina (albo serwer go odrzucił). MCP agenta nadal używa pola wyżej. Skille, Prompty, wysyłka, zachowanie serwera i synchronizacja czekają na token admina — wklej go, nie podnoś roli tokena agenta.',
  tokenStatusUnreachable: 'Nie dostałem odpowiedzi z serwera — nie wiem, czy token jest dobry.',
  tokenStatusMissing: 'Nie ma tokena admina. MCP agenta działa z polem wyżej. Wklej token admina, żeby odblokować Skille, Prompty, wysyłkę, zachowanie i synchronizację.',
  tokenRecheck: 'Sprawdź ponownie',
  rowDelete: 'Usuń',
  rowDeleteConfirm: 'Na pewno?',
  rowEdit: 'Edytuj',
  rowCopyReference: 'Kliknij, żeby skopiować odwołanie — agent z Pomnią pobierze resztę',
  rowCopyText: 'Kopiuj treść',
  rowCopyCategory: 'Kopiuj kategorię',
  rowCopyCategoryHint: 'Wskaźnik do tej kategorii w Pomni — agent sam wczyta aktualną listę',
  copiedReference: 'Odwołanie — agent pobierze treść z Pomni',
  copiedCategory: 'Odwołanie — agent wczyta kategorię z Pomni',
  copiedTextInstead: 'Skopiowano treść — paczki bez kategorii serwer nie rozpozna po nazwie',
  pickAdd: 'Dodaj do wspólnego odwołania',
  pickAddCategory: 'Dodaj kategorię do wspólnego odwołania',
  pickUnavailable: 'Paczka bez kategorii — serwer nie rozpozna jej po nazwie, więc kliknięcie kopiuje treść',
  pickSummary: (skills, prompts, categories) =>
    [
      skills ? plCount(skills, 'skill', 'skille', 'skilli') : '',
      categories ? plCount(categories, 'kategoria', 'kategorie', 'kategorii') : '',
      prompts ? plCount(prompts, 'prompt', 'prompty', 'promptów') : '',
    ]
      .filter(Boolean)
      .join(' · '),
  pickCopy: 'Kopiuj odwołanie',
  pickClear: 'Wyczyść',
  skillDeleted: (name) => `Usunięto skill: ${name}`,
  promptDeleted: (name) => `Usunięto prompt: ${name}`,
  skillsCategorySection: (category) => `KATEGORIA: ${category.toUpperCase()}`,
  skillsUncategorised: 'bez kategorii',
  ingestTitle: 'Do Pomnia',
  ingestLead: 'Wrzuć pliki — Pomnia rozpozna, co to jest, i wyśle na serwer.',
  ingestPick: 'Wybierz pliki',
  ingestFormats: 'PDF, DOCX, EPUB, MD, TXT oraz eksporty rozmów: ZIP, JSON, JSONL.',
  ingestNoteCount: (n) => plCount(n, 'notatka', 'notatki', 'notatek'),
  ingestStaged: (n) => `Gotowe do wysyłki: ${plCount(n, 'notatka', 'notatki', 'notatek')}.`,
  ingestNothingStaged: 'Nic nie czeka na wysyłkę.',
  ingestSend: 'Wyślij na serwer',
  ingestClear: 'Wyrzuć',
  ingestSendHint:
    'Nieudana wysyłka nie kasuje tego, co przetworzone — ponowna próba nie znaczy parsowania PDF-a od nowa. Zapis wymaga tokena admina.',
  ingestParseFailed: 'Nie udało się przetworzyć plików',
  ingestParsedWithErrors: (ok, bad) => `Przetworzone: ${ok}, pominięte: ${bad}`,
  ingestSentTitle: (n) => `Wysłane: ${plCount(n, 'notatka', 'notatki', 'notatek')}`,
  ingestSentDetail: 'Serwer zaindeksuje je u siebie. Nic nie zostało skasowane.',
  ingestPushReason: (reason) =>
    reason === 'no-target'
      ? 'Brak adresu serwera — uzupełnij w zakładce Podłącz'
      : reason === 'no-token'
        ? 'Potrzebny token admina — token agenta nie ma prawa zapisu'
        : reason === 'nothing-staged'
          ? 'Nie ma czego wysłać'
          : 'Wysyłka nie powiodła się',
  seenClientsTitle: 'Agenci, którzy korzystali z pamięci',
  seenClientsLead: 'Prosto z serwera — kto się faktycznie połączył.',
  seenClientsEmpty: 'Jeszcze nikt się nie zgłosił.',
  seenClientsUnsupported:
    'Ten serwer tego nie raportuje — potrzebuje brain-core 0.1.78 lub nowszego.',
  seenClientsConnects: (n) => plCount(n, 'połączenie', 'połączenia', 'połączeń'),
  agentBehaviourTitle: 'Zachowanie agenta',
  agentBehaviourLead:
    'Stosuje je serwer, który odpowiada agentom — nie ta aplikacja. Przy zdalnym mózgu zmiana jest wysyłana na serwer.',
  handshake: 'Powitanie',
  handshakePlaceholder: 'OK to Go Go Go',
  handshakePhrase: 'Fraza dowodu',
  handshakePhraseHint:
    'Fraza, którą agent (Claude/Cursor…) ma powiedzieć na start pierwszej odpowiedzi = dowód, że Pomnia działa. Po zmianie frazy: Podłącz → zapisz regułę, potem nowa sesja.',
  handshakePhraseSave: 'Zapisz frazę',
  handshakePhraseSaved: 'Fraza powitania zapisana',
  handshakePhrasePreview: (phrase) => `Agent otworzy odpowiedź: „${phrase}”`,
  handshakePhraseEmpty: 'Fraza nie może być pusta.',
  handshakePhraseTooShort: 'Wpisz swoją frazę (min. 2 znaki).',
  handshakeEnabled: 'Powitanie',
  handshakeEnabledHint:
    'Gdy włączone — agent ma zacząć pierwszą odpowiedź w rozmowie tą frazą. Wyłącz, jeśli nie chcesz powitania. Po zmianie: Podłącz → zapisz regułę + nowa sesja.',
  handshakeRefreshHint:
    'Po zmianie frazy: Podłącz → klient (Claude / Cursor / Antigravity) → pamięć dla agenta → „Zapisz regułę na dysk”, potem NOWA sesja (aktywne nie przeładują CLAUDE.md / pomnia.mdc / GEMINI.md).',
  autoCheckpoint: 'Kontynuacja sesji',
  autoCheckpointEnabled: 'Zapis postępów',
  autoCheckpointEnabledHint:
    'Gdy włączone (domyślnie) — agent może zapisać milestone przez checkpoint_session bez frazy „zapisz do Pomnia” (decyzja, fix+ścieżka, błąd+komenda, architektura). Świadomy pełny zapis nadal wymaga frazy → save_conversation.',
  profilePreview: 'Profil',
  profilePreviewTitle: 'PROFIL',
  profilePreviewSubtitle: 'Kim jesteś dla agenta',
  profilePreviewClose: 'Zamknij podgląd profilu',
  profilePreviewFooter: '§ PROFIL = osoba · Zapisz → USER.md',
  profilePreviewSave: 'Zapisz',
  profilePreviewSaving: 'Zapisuję…',
  profilePreviewSaved: 'Zapisano USER.md w vault',
  profilePreviewSaveFailed: 'Nie udało się zapisać',
  profilePreviewSaveTooLong: (max) => `Za długi profil — maks. ${max} znaków`,
  profilePreviewEditorHint: '§ PROFIL = Ty · § TECH = tożsamość projektu (nie changelog) · § KOMUNIKACJA',
  profilePreviewCopy: 'Kopiuj',
  profilePreviewCopied: 'Skopiowano USER.md',
  profilePreviewCopyFailed: 'Nie udało się skopiować',
  profilePreviewLoading: 'Profiluję…',
  profilePreviewProgressVault: 'Czytam USER.md…',
  profilePreviewProgressNotes: 'Szukam sygnałów w notatkach…',
  profilePreviewProgressSearch: 'Szukam w Brain…',
  profilePreviewProgressModel: 'Składam profil…',
  profilePreviewProgressDone: 'Gotowe',
  profilePreviewEmptyVault: 'Sejf zablokowany — odblokuj vault, żeby zobaczyć profil.',
  profilePreviewEmptyBrain: 'Lokalna wyszukiwarka nie działa — uruchom Brain na stronie Brain.',
  profilePreviewEmptyKnowledge: 'Uzupełnij § PROFIL (kim jesteś) i Zapisz — TECH to projekt, nie Ty.',
  connectPageLeadMini: 'Jedno polecenie — agent podłącza się sam.',
  showMore: 'Więcej',
  showLess: 'Mniej',
  connectServerMini: 'Serwer',
  connectAddressLabel: 'Adres',
  connectTokenLabel: 'Token',
  connectTokenPlaceholderMini: 'Wklej token',
  connectStatusConnected: 'Połączono',
  connectStatusOffline: 'Brak połączenia',
  connectStatusOther: 'Inny serwer',
  connectRefresh: 'Odśwież',
  connectCountNotes: (n) => plCount(n, 'notatka', 'notatki', 'notatek'),
  connectCountSessions: (n) => plCount(n, 'sesja', 'sesje', 'sesji'),
  connectCountDocs: (n) => plCount(n, 'dokument', 'dokumenty', 'dokumentów'),
  connectLocalReady: 'lokalnie gotowe',
  connectReachable: 'działa',
  connectUnreachable: 'brak odpowiedzi',
  connectTokenRejectedShort: 'Serwer nie przyjął tego tokena.',
  connectAdminNeededShort: 'Skille i prompty potrzebują tokena administratora.',
  agentBrainModeMini: 'Pamięć dla agenta',
  agentBrainModeHintMini: 'Czyta pamięć na starcie i zapisuje ważne momenty.',
  seenClientsUnsupportedShort: 'Ten serwer nie podaje listy połączeń.',
  connectPageLead:
    'Skopiuj konfigurację MCP i wklej u klienta (Cursor, Claude, Antigravity…) — Pomnia przepisuje blok `pomnia` na Brain tej aplikacji, inne serwery zostawia.',
  connectChecklistTitle: 'Pierwsze podłączenie (4 kroki)',
  connectStepUrl: 'URL Brain MCP (brain-core :7865)',
  connectStepToken: 'Token Bearer (wymagany dla remote)',
  connectStepCopy: 'Kopiuj mcp.json (jeden pomnia → /mcp)',
  connectStepReload: 'Przeładuj klienta MCP (np. Reload Window)',
  connectCopyForClient: (name) => `Kopiuj mcp.json dla ${name}`,
  connectTokenPlaceholder: 'Bearer token (wymagany dla remote)',
  connectTokenRequiredMini: 'Bez tokena MCP nie zadziała.',
  connectTokenRequired: 'Bez tokena remote MCP zwykle nie zadziała — wklej lub utwórz poniżej.',
  connectOpenDashboard: 'Otwórz panel tokenów',
  connectPlainHttpWarn:
    'Ten adres Brain to zwykły HTTP poza localhost — hasło i token Bearer idą jawnym tekstem. Preferuj HTTPS (proxy) albo WireGuard.',
  connectPartialTitle: 'Niepełny mcp.json — brak vault/library',
  connectPartialDetail:
    'Jeden serwer `pomnia` → /mcp to komplet. Skopiuj świeży snippet poniżej.',
  connectPartialFix: 'Skopiuj pełny config poniżej i nadpisz / zmerguj mcp.json',
  connectMacNoAppHint:
    'Bez aplikacji Desktop: docs/CURSOR-MCP.md — ten sam pełny JSON MCP (przykład Cursor; kształt dla innych klientów w Connect).',
  agentBrainMode: 'Tryb Brain dla agenta',
  agentBrainModeHint: 'Reguła dla agenta: czyta pamięć na starcie, zapisuje kamienie milowe.',
  agentBrainModeHintMore: 'Trafia tam, gdzie klient jej szuka: Cursor rules, CLAUDE.md, GEMINI.md.',
  agentBrainModeBriefTitle: 'Reguła agenta (Tryb Brain / Pomnia)',
  agentBrainModeBriefCopy: 'Kopiuj regułę do pliku',
  agentBrainModeBriefWrite: 'Zapisz regułę na dysk',
  agentBrainModeBriefWritten: 'Reguła Pomnia zapisana',
  agentBrainModeBriefWriteFailed: 'Nie udało się zapisać reguły',
  agentBrainModeRuleCopy: 'Kopiuj regułę (AGENTS.md / rules)',
  agentBrainModeNoPath:
    'Ten klient nie ma stałej ścieżki reguł — wklej blok do AGENTS.md albo system promptu.',
  agentBrainModeRefreshHint:
    'Po zmianie frazy Handshake: zapisz regułę ponownie. Cursor: skopiuj pomnia.mdc też do `.cursor/rules/` w projekcie (Agent ładuje reguły workspace), potem Reload Window + NOWA sesja. Claude / Antigravity: pełny restart + nowy czat. Aktywne czaty nie przeładują CLAUDE.md / pomnia.mdc / GEMINI.md.',
  embeddedBrainNotRunning: 'Lokalna wyszukiwarka nie działa. Otwórz zakładkę',
  embeddedBrainNotRunningLink: 'Brain',
  settingsTitle: 'Ustawienia',
  settingsLead: 'Vault, integracje i bezpieczeństwo.',
  vault: 'Vault',
  lockVault: 'Zablokuj',
  knowledgePathOpen: (path) => `Wiedza (USER.md, distilled): ${path}`,
  knowledgePathLocked: 'otwórz vault',
  brainBridge: 'Most do Brain',
  brainBridgeLead:
    'Eksportuj rozmowy ze snapshotu jako notatki markdown — trafią do vaultu Brain i do indeksu RAG.',
  snapshot: 'Snapshot',
  outDir: 'Folder docelowy',
  exportNotes: 'Eksportuj',
  mcpClients: 'Klienci MCP',
  mcpClientsLead:
    'Te aplikacje czytają pamięć z Pomni. To niezależne od tego, czy oddają swoje rozmowy — czytać potrafi każdy klient mówiący MCP. Wybierz, które widać w zakładce Connect: wykryte pokazują się domyślnie — przypnij brakujące albo ukryj nieużywane.',
  profileBlurbs: {
    lite: 'Na kartę, na której ósemka się nie zmieści. Wybrana przez to, co działa, nie przez jakość — niemierzona względem bramki.',
    standard: 'Najlepszy zmierzony przerób: wyższe oceny niż 14B i mniej więcej dwukrotnie szybciej.',
  },
  manualShow: 'Wolę wkleić sam do pliku konfiguracyjnego →',
  manualHide: 'Ukryj konfigurację ręczną',
  manualLead: (outerKey) => `Wklej jeden kształt pod klucz \`${outerKey}\` w pliku MCP klienta.`,
  manualWhen: (id) =>
    id === 'http'
      ? 'Klient przyjmuje URL — większość tak działa, zacznij od tego.'
      : id === 'server-url'
        ? 'Klient nazywa to pole `serverUrl` (Antigravity, Windsurf).'
        : 'Klient umie tylko uruchomić polecenie (Claude Desktop). Wymaga Node.',
  manualOuterKeyNote: 'VS Code nazywa ten klucz `servers`.',
  manualCopy: 'Kopiuj',
  manualCopied: 'Skopiowane',
  agentPromptLeadFull:
    'Najszybsza droga: wklej to agentowi — także takiemu, którego nie ma na liście. Jeśli widzi serwer, sam dopisze Pomnię. Jeśli jest w chmurze, wywoła ją przez ten komputer.',
  agentPromptCopy: 'Kopiuj polecenie',
  agentPromptCopied: 'Skopiowane',
  agentPromptSecret: 'Token nie jest w tej treści — agent czyta go z pliku.',
  agentPromptShow: 'Pokaż treść',
  agentPromptHide: 'Ukryj',
  strategyHybrid: 'czaty + config',
  strategySnapshot: 'tylko config',
  strategySnapshotHint:
    'To narzędzie nie udostępnia swoich rozmów w czytelnym formacie — zbieramy tylko jego konfigurację. Pamięć czyta normalnie, przez MCP.',
  sourceMcpReads: '✅ czyta pamięć przez MCP',
  sourceMcpNotConnected: '◽ MCP niepodłączone — skonfiguruj w Connect',
  sourceMcpUnreachable: '⚠️ Nie odpowiada — MCP nie wskazuje na ten Brain',
  sourceChatsCount: (n) => `${n} rozmów`,
  sourceNoChats: 'brak czatów do wyciągnięcia',
  sourceChatsUnreadable: 'czaty nieczytelne (DB > 256 MB)',
  cursorEmptyCaptureTitle: 'Cursor: 0 czatów',
  cursorEmptyCaptureDetail:
    'Backup się wykonał. state.vscdb ma ponad 256 MB, więc Pomnia nie czyta go w aplikacji — pełne parsowanie zawiesiłoby program. Nie ma też transkryptów agenta w ~/.cursor/projects, więc ta lista zostaje pusta. Backup nie jest zepsuty.',
  cursorEmptyCaptureUnknown:
    'Ten backup Cursora zapisał 0 rozmów. Tak jest, gdy state.vscdb ma ponad 256 MB (parsowanie pominięte) albo gdy nie ma lokalnych czatów ani transkryptów agenta.',
  cursorEmptyCaptureFile:
    'To baza Cursora (state.vscdb), nie eksport czatów. Import jej nie czyta — duży plik jest pomijany, żeby aplikacja się nie zawiesiła.',
  cursorEmptyCaptureNext:
    'Dalej: wgraj eksport czatów (ZIP, JSON lub JSONL) albo zmniejsz bazę Cursora i zrób backup jeszcze raz. Transkrypty agenta, gdy są, wchodzą same.',
  cursorEmptyCaptureAction: 'Otwórz Import',
  detectedOnMachine: 'Wykryty na tym komputerze',
  notFound: 'Nie znaleziono',
  customOverride: 'własne',
  resetAutoDetect: 'Przywróć auto-wykrywanie',
  snapshots: 'Snapshoty',
  verifyIntegrity: 'Sprawdź integralność',
  snapshotsEmpty:
    'Brak snapshotów — uruchom backup z Dashboardu, żeby utworzyć pierwszą zamkniętą kopię.',
  snapshotsCount: (n) =>
    `${n} zamkniętych kopii punktowych. Nowe snapshoty tworzysz z Dashboardu.`,
  unlockVaultForSnapshots: 'Odblokuj vault, żeby zobaczyć snapshoty.',
  moreSnapshots: (n) => `+ ${n} więcej…`,
  securityAbout: 'Bezpieczeństwo i informacje',
  securityPortability:
    'Skopiuj cały folder vaultu (np. C:\\Vault lub ~/Vault) na inny komputer → Otwórz vault → hasło.',
  securityAboutCli: (identity) =>
    `${identity} · ten sam silnik działa też w trybie CLI (bez okna).`,
  antivirusTitle: 'Windows / antywirus',
  antivirusLead:
    'Obecne buildy open-source są niepodpisane — SmartScreen i Symantec/Defender mogą ostrzegać przy każdym nowym setup.exe. To normalne (nowy hash = zerowa reputacja), nie wirus.',
  antivirusWhy:
    'SmartScreen: „Więcej info → Uruchom mimo to”. Symantec: „ufam temu plikowi” raz jest OK. Folder instalacji wykluczaj tylko gdy AV dalej kwarantannuje instalację albo vault — to obejście, nie docelowy UX.',
  antivirusSigningNote:
    'Cel: Authenticode (OV/EV lub Azure Trusted Signing), żeby instalator „po prostu działał” bez ostrzeżeń. Do tego czasu nie wyłączaj AV i nie budujemy produktu na liście wyjątków.',
  antivirusOpenInstallFolder: 'Otwórz folder instalacji',
  linuxUnsignedTitle: 'Linux / niepodpisany build',
  linuxUnsignedLead:
    'AppImage i deb są niepodpisane jak Windows setup — to uczciwość, nie błąd. Weryfikuj SHA-256 z Releases. Brak auto-update: pobierasz nowy plik ręcznie.',
  previewMode: 'Tryb podglądu (bez backendu Electron) — dane są przykładowe.',
  importTitle: 'Importuj',
  importLead: 'Wgraj eksport z Claude.ai, ChatGPT, Gemini albo Grok — trafi do vaultu.',
  importPick: 'Wybierz plik eksportu lub upuść tutaj',
  importPickBusy: 'Importuję…',
  importVaultClosed: 'Najpierw odblokuj vault',
  importFormats: 'ZIP · JSON · JSONL · MD — rozpoznaje źródło automatycznie',
  importSelect: 'Wybierz plik…',
  importChatSection: 'Eksporty czatów',
  importChatDrop: 'Upuść eksport tutaj',
  importChatSealedToast: (added, updated, skipped) => {
    const parts: string[] = []
    if (added) parts.push(`Zapieczętowano ${added} nowe`)
    if (updated) parts.push(`zaktualizowano ${updated}`)
    if (skipped) parts.push(`pominięto ${skipped}`)
    return parts.join(' · ')
  },
  importChatAllDuplicatesDetail: 'Wszystkie rozmowy były już w vaulcie.',
  importChatNothingRecognized: 'Nic rozpoznawalnego w tym pliku',
  importChatFailedToast: 'Import czatów nie powiódł się',
  importChatConfirmTitle: 'Potwierdź zapis do vaultu',
  importChatConfirmSource: (source) => `Źródło: ${source}`,
  importChatConfirmStats: (conversations, messages) =>
    `${conversations} rozmów · ${messages} wiadomości`,
  importChatConfirmTitles: 'Pierwsze tytuły',
  importChatConfirmGenericWarn:
    'Nie rozpoznano formatu eksportu — treść zostanie zapisana jako pojedyncza rozmowa',
  importChatConfirmSeal: 'Zapisz do vaultu',
  importChatConfirmCancel: 'Anuluj',
  importChatConfirmDedup: (added, updated, skipped) => {
    const parts: string[] = []
    if (added) parts.push(`${added} nowych`)
    if (updated) parts.push(`${updated} zaktualizowanych`)
    if (skipped) parts.push(`${skipped} już w vaultcie`)
    return parts.join(' · ')
  },
  importDocSection: 'Dokumenty',
  importDocPick: 'Wybierz PDF, DOCX lub EPUB — albo upuść tutaj',
  importDocBusy: 'Importuję dokument…',
  importDocFormats: 'PDF · DOCX · EPUB · MD · TXT — zaszyfrowane w vault, indeks w wyszukiwarce',
  importDocSelect: 'Wybierz dokument…',
  importDocDrop: 'Upuść plik tutaj',
  importDropFailed: 'Upuszczenie nie powiodło się',
  importDropNoPath: 'Nie udało się odczytać ścieżki pliku. Użyj „Wybierz plik…”.',
  importUnsupportedFormat: 'Nieobsługiwany format',
  importDocDuplicateToast: 'Dokument już jest w vaulcie — pominięto',
  importDocDone: 'Dokument zaimportowany',
  importDocOcrHint: 'Mało tekstu — prawdopodobnie skan. Uruchom OCR, potem zindeksujemy ten dokument.',
  importDocOcrRun: 'Uruchom OCR',
  importDocOcrBusy: 'OCR w toku…',
  importDocOcrDoneToast: (pages) => `OCR gotowy (${pages} str.)`,
  importDocOcrFailedToast: 'OCR nie powiódł się',
  importDocBrainOff: 'Uruchom lokalną wyszukiwarkę (Brain), żeby zindeksować chunki.',
  importDocQueuedHint: 'Zapisano w vault — indeks po uruchomieniu Brain.',
  importDocIndexedToast: (chunks) => `Zindeksowano ${chunks} chunków`,
  importDocQueuedToast: 'Zapisano — indeks po uruchomieniu Brain',
  importDocFailedToast: 'Import dokumentu nie powiódł się',
  importDocNotIndexedBadge: 'bez indeksu',
  importDocIndexedBadge: (chunks) => `${chunks} chunków`,
  importDocPagesBadge: (n) => `${n} str.`,
  importDocEncryptedBadge: 'zaszyfrowany w vault',
  importDocProgressParse: 'Parsowanie',
  importDocProgressOcr: 'OCR',
  importDocProgressIndex: 'Indeksowanie',
  importDocProgressBrainStart: 'Uruchamianie wyszukiwarki',
  importDocProgressEncrypt: 'Szyfrowanie w vault',
  importDocLibraryTitle: 'Dokumenty w vault',
  importDocLibraryEmpty: 'Brak zaimportowanych dokumentów w library.cvb.',
  importDocLibraryStats: (count, size) => `${count} dok. · ${size}`,
  importDocLibraryFilter: 'Filtruj po nazwie…',
  importDocLibraryFilterEmpty: 'Brak dokumentów pasujących do filtra.',
  importDocLibrarySort: 'Sortuj dokumenty',
  importDocLibrarySortDate: 'Data dodania',
  importDocLibrarySortName: 'Nazwa',
  importDocLibrarySortSize: 'Rozmiar',
  importDocLibraryPending: 'czeka na indeks',
  importDocLibraryIndexed: 'zindeksowany',
  importDocDeleteAria: (name) => `Usuń „${name}”`,
  importDocDeleteConfirm: (name) =>
    `Usunąć „${name}”? Usuniemy tylko bloby tego dokumentu (nie czaty/snapshoty).`,
  importDocDeletedToast: (name) => `Usunięto ${name}`,
  importDocDeleteFailedToast: 'Nie udało się usunąć dokumentu',
  importProviders: 'Skąd pobrać eksport',
  importProviderClaude: 'Settings → Privacy → Export data → conversations.json (ZIP)',
  importProviderChatgpt: 'Settings → Data controls → Export data → conversations.json (ZIP)',
  importProviderGemini:
    'Takeout → My Activity → tylko Gemini Apps → Multiple formats → JSON (nie HTML / nie Gems)',
  importProviderGrok: 'Account → export conversations → ZIP/JSON',
  importLegalNote:
    'Pomnia importuje tylko oficjalne eksporty — bez logowania do kont. Claude Desktop / Gemini wymagają eksportu z wersji webowej.',
  brainStateTitle: 'Stan Brain',
  brainDoctorRun: 'Sprawdź stan',
  brainDoctorRunning: 'Sprawdzanie…',
  brainDoctorTitle: 'Diagnostyka (doctor)',
  brainDoctorCopy: 'Kopiuj raport',
  brainDoctorCopied: 'Raport skopiowany',
  brainDoctorCopyFailed: 'Nie udało się skopiować raportu',
  brainDoctorOpenLogs: 'Otwórz logi',
  brainDoctorSummary: (ok, warn, fail) => `${ok} OK · ${warn} WARN · ${fail} FAIL`,
  brainStateLastDistill: (rel) => `Ostatnia destylacja ${rel}`,
  brainStateLoading: 'Wczytywanie stanu pipeline…',
  brainStateChatsInTools: 'Czaty w narzędziach',
  brainStateDistilled: 'Zdestylowane',
  brainStateDistilledHint: 'z bieżącego skanu narzędzi',
  brainStateVaultNotes: (n) => `vault: ${n} notatek`,
  brainStateBacklog: 'Kolejka',
  brainStatePendingNew: (n) => `+${n} nowych`,
  brainStateUncountable: 'nie do policzenia (DB > 256 MB)',
  brainPipeCollect: 'Zbieraj',
  brainPipeCollectNote: 'z asystentów',
  brainPipeDistill: 'Destyluj',
  brainPipeDistillNote: 'lokalny model',
  brainPipeIndex: 'Indeksuj',
  brainPipeIndexNote: 'embeddingi',
  brainPipeDeploy: 'Wyślij',
  brainPipeDeployNote: 'do Brain',
  cancel: 'Anuluj',
  distillEmptyBacklog: 'Brak nowych sesji do destylacji',
  distillEmptyBacklogDetail: 'Wszystkie czaty z wybranych źródeł są już w ledgerze destylacji.',
  activityBanner: formatActivityBanner,
  flowLiveBadge: formatFlowLiveBadge,
  flowFocusBanner: formatFlowFocusBanner,
  flowLastMcpBadge: formatFlowLastMcpBadge,
  healthTitle: 'Diagnostyka',
  healthLead: 'Szybki przegląd — co musi działać, żeby pamięć i MCP były gotowe.',
  healthRefresh: 'Odśwież',
  healthVault: 'Vault',
  healthOllama: 'Ollama',
  healthEmbedModel: 'Model embeddingów',
  healthChatModel: 'Model destylacji',
  healthBrainCore: 'Lokalna wyszukiwarka',
  healthMcp: 'Brain MCP',
  healthVersions: 'Wersje',
  healthNotice: 'Uwaga',
  versionSkewShort: 'inne wydanie',
  versionSkewPair: (client, brain) => `Desktop ${client ?? '—'} · Brain ${brain ?? '—'}`,
  versionSkew: (a) => formatVersionSkew(a, 'pl') ?? '',
  healthDeployPath: 'Folder deploy (opcjonalnie)',
  healthOpenLogs: 'Otwórz logi',
  healthOk: 'OK',
  healthFail: 'Problem',
  healthSkip: 'Pominięte',
  healthChecking: 'Sprawdzam…',
  navDashboard: 'Dashboard',
  navBrowse: 'Czaty',
  navImport: 'Import',
  navBrain: 'Brain',
  navSkills: 'Skille',
  navConnect: 'Podłącz',
  navSettings: 'Ustawienia',
  navGuide: 'Jak to działa',
  navNavigate: 'Nawigacja',
  browseLeadLoading: 'Ładowanie rozmów z vaultu…',
  browseLeadEmpty: 'Brak rozmów w tym vaulcie — zaimportuj je z zakładki Import.',
  browseLeadCount: (n) =>
    `${n} rozmów ze wszystkich źródeł — wyszukiwanie lokalne, bez GPU.`,
  browseSearchPlaceholder: 'szukaj w treści wszystkich czatów…',
  browseFilterAll: 'Wszystkie',
  browseNoVaultLead: 'Odblokuj vault, żeby przeglądać i szukać w zagregowanych czatach.',
  browseLoading: 'ładowanie…',
  browseNoMatches: 'Brak trafień w treści.',
  browseEmptyYet: 'Tu jeszcze nic nie ma.',
  browseEmptySource: 'Brak czatów z tego źródła.',
  browseEmptyYetHint: 'Uruchom backup z Dashboardu albo wgraj eksporty przez Import.',
  browseEmptySourceHint: 'Wybierz inny filtr źródła powyżej.',
  browseSelectToRead: 'Wybierz rozmowę, żeby ją przeczytać.',
  browseHits: (n) => `${n} trafień`,
  browseMsgs: (n) => `${n} wiad.`,
  browseMessages: (n) => `${n} wiadomości`,
  sidebarBusyDistill: 'destylacja…',
  sidebarBusyImport: 'import…',
  sidebarBusyGeneric: 'praca w tle…',
  lockVaultBtn: 'Zablokuj vault',
  vaultLocked: 'zablokowany',
  vaultToastCreated: 'Utworzono vault',
  vaultToastCreateFailed: 'Nie udało się utworzyć vaultu',
  vaultToastUnlocked: 'Vault odblokowany',
  vaultToastUnlockFailed: 'Odblokowanie nieudane',
  vaultToastLocked: 'Vault zablokowany',
  errorBoundaryTitle: 'Ta strona się wysypała',
  errorBoundaryHint: 'Kliknij inną zakładkę w menu, albo przeładuj aplikację.',
  errorBoundaryReload: 'Przeładuj',
  unexpectedError: 'Nieoczekiwany błąd',
  guideTitle: 'Mapa Pomnia',
  guideSubtitle: 'Jak to działa',
  guideLead:
    'Gdzie co się dzieje — od surowych logów asystentów po wyszukiwanie przez MCP. Lokalnie domyślnie; chmura tylko gdy sam włączysz deploy LAN albo opcjonalne API destylacji.',
  flowIdleHoverCaption: 'Najedź na element, żeby zobaczyć, co robi',
  guideStep1Title: 'Krok 1 — Zbieranie',
  guideStep1Body:
    'Cursor, Claude Code, Antigravity… — Pomnia czyta żywe logi z dysku albo importuje eksporty ZIP/JSON.',
  guideStep1Where: 'Dashboard → Backup · Import',
  guideStep2Title: 'Krok 2 — Vault Pomnia',
  guideStep2Body:
    'Folder vaultu, który wybrałeś przy tworzeniu (np. C:\\Vault lub ~/Vault — nazwa dowolna, czasem *.pomnia). Zaszyfrowane snapshoty + dokumenty. To archiwum, nie wyszukiwarka i nie katalog danych aplikacji.',
  guideStep2Where: 'Dashboard · Ustawienia → Vault',
  guideStep3Title: 'Krok 3 — Destylacja',
  guideStep3Body:
    'Ollama (qwen) skraca rozmowy do notatek w brain-notes/ — skróty, NIE pełne kopie czatów.',
  guideStep3Where: 'Brain → Przygotuj pamięć',
  guideStep4Title: 'Krok 4 — Wyszukiwarka',
  guideStep4Body:
    'Embedded brain buduje library.db — chunki + embeddingi lokalnie na tym komputerze.',
  guideStep4Where: 'Brain → Lokalna wyszukiwarka',
  guideStep5Title: 'Krok 5 — Agent przez MCP',
  guideStep5Body:
    'Klient MCP łączy agenta z lokalną wyszukiwarką. Podczas kodowania agent może wołać search_library (RAG) i opcjonalnie ładować skills — to nie jest zapis do pamięci, tylko pytanie w trakcie pracy.',
  guideStep5Where: 'Connect · search_library · get_skill',
  guideStepOptionalTitle: 'Opcjonalnie — serwer Brain',
  guideStepOptionalBody:
    'Deploy kopii notatek na opcjonalny serwer Brain w sieci LAN — wspólna pamięć dla wielu maszyn.',
  guideStepOptionalWhere: 'Brain → Zaawansowane → Deploy',
  guideDocsTitle: 'Dokumenty (PDF / EPUB)',
  guideDocsBody:
    'Import → vault (zaszyfrowane) → bezpośredni indeks embeddingów. BEZ destylacji LLM — tylko chunk + embed.',
  guideDocsWhere: 'Import → Dokumenty',
  guideOpenTab: 'Otwórz zakładkę',
  guideFlowReplay: 'Odtwórz demo',
  guideFlowReplayLast: 'Odtwórz ostatnią aktywność',
  guideFlowReplayLastNone: 'Brak zapisanej aktywności — uruchom destylację, import lub zapytanie MCP.',
  guideFlowReplayLastBusy: 'Poczekaj — trwa operacja na żywo.',
  guideFlowReplayHint: 'Demo kroków albo odtworzenie ostatniej realnej operacji (destylacja, import, MCP)',
  guideFlowMainLegend: 'Ścieżka czatów',
  guideFlowDocsLegend: 'Ścieżka dokumentów',
  guideFlowOptionalLegend: 'Opcjonalnie',
  guideFlowAgentLegend: 'Zapytanie agenta',
  guideFlowMiniExpand: 'Pełna mapa →',
  flowEdgeMemoryReturn: 'odpowiedź z pamięci',
  flowNodeAiLabel: 'Narzędzia AI',
  flowNodeAiHint: 'Cursor, Claude Code, Antigravity — surowe logi sesji na dysku lokalnym.',
  flowNodeAiDisk: 'Cursor · Claude · Antigravity',
  flowNodeVaultLabel: 'Folder vaultu',
  flowNodeVaultLabelPip: 'Vault',
  flowNodeVaultHint:
    'Zaszyfrowane archiwum (header.json, blobs, skills/, USER.md, distilled…) — cały folder, np. C:\\Vault lub ~/Vault.',
  flowNodeVaultDisk: 'np. C:\\Vault · ~/Vault',
  flowNodeDistillLabel: 'Destylacja',
  flowNodeDistillHint: 'Ollama (qwen) skraca rozmowy do zwięzłych notatek — nie pełne kopie czatów.',
  flowNodeDistillDisk: 'localhost:11434',
  flowNodeNotesLabel: 'brain-notes',
  flowNodeNotesHint: 'Zdestylowane skróty sesji gotowe do indeksowania.',
  flowNodeNotesDisk: 'notes/distilled',
  flowNodeLibraryLabel: 'library.db',
  flowNodeLibraryLabelPip: 'library.db',
  flowNodeLibraryHint: 'Embedded brain: chunki tekstu + wektory embeddingów lokalnie na tym PC.',
  flowNodeLibraryDisk: 'core-data/library.db',
  flowNodeMcpLabel: 'Agent przez MCP',
  flowNodeMcpLabelPip: 'Agent MCP',
  flowNodeMcpHint: 'Agent łączy się przez MCP — most do lokalnej wyszukiwarki Brain.',
  flowNodeMcpDisk: 'Connect · mcp.json',
  flowAgentLayerSkills: 'skills',
  flowAgentLayerSearch: 'search_library',
  flowFinaleCaption: 'Indeks gotowy — pamięć dostępna dla agenta',
  flowWaitingCaption: 'Gdy coś się dzieje, podświetli się tylko aktywna ścieżka',
  flowMiniStatus: (state) => (state.kind === 'idle' ? 'Bezczynnie' : formatFlowFocusBanner(state)),
  dashboardActivityNow: (state) => formatFlowLiveBadge(state),
  dashboardActivityLast: (relative) => `Ostatnia aktywność: destylacja ${relative}`,
  dashboardActivityNone: 'Brak ostatniej destylacji — uruchom Brain, aby przygotować pamięć',
  flowNodeImportLabel: 'Import',
  flowNodeImportHint: 'PDF, EPUB, ZIP — trafia do vaultu bez destylacji LLM.',
  flowNodeImportDisk: 'vault/library.cvb',
  flowNodeDocsIndexLabel: 'Indeks',
  flowNodeDocsIndexHint: 'Chunk + embed — bez destylacji.',
  flowNodeDocsIndexDisk: 'library.db (docs)',
  flowNodeDeployLabel: 'Deploy',
  flowNodeDeployHint: 'Opcjonalna kopia notatek na zdalny serwer Brain.',
  flowNodeDeployDisk: 'serwer Brain (opc.)',
  helpDontKnowStart: 'Nie wiem od czego zacząć →',
  statusStripTitle: 'Gdzie jesteś teraz',
  statusDoctorFail: 'Doctor FAIL',
  statusVault: 'Vault',
  statusVaultOpen: 'otwarty',
  statusVaultClosed: 'zamknięty',
  statusBrain: 'Brain lokalny',
  statusBrainRunning: 'działa',
  statusBrainStopped: 'wyłączony',
  statusOllama: 'Ollama',
  statusOllamaOk: 'OK',
  statusOllamaFail: 'brak połączenia',
  statusOllamaOptional: 'opcjonalne (zdalny Brain)',
  statusBrainRemote: 'zdalny',
  statusChecking: 'sprawdzam…',
  statusLastDistill: 'Ostatnia destylacja',
  statusNoDistill: 'jeszcze nie było',
  statusPendingDocs: (n) => `${n} dok. czeka na indeks`,
  statusPendingDocsNone: 'brak oczekujących',
  statusDocuments: 'Dokumenty',
  dashboardTitle: 'Centrum dowodzenia',
  dashboardLead:
    'Rozmowy z twoich asystentów w jednym zaszyfrowanym vaulcie — czyta je każdy agent mówiący MCP.',
  dashboardRescan: 'Rescan',
  dashboardStatSources: 'Źródła',
  dashboardStatSourcesSub: 'zainstalowane',
  dashboardStatChats: 'Czaty',
  dashboardStatChatsSub: 'do wyciągnięcia',
  dashboardStatSnapshots: 'Snapshoty',
  dashboardStatSnapshotsClosed: 'brak vaultu',
  dashboardStatSkills: 'Skills',
  dashboardStatSkillsSub: (own, imported) => `${own} własnych · ${imported} zaimportowanych`,
  dashboardStatDistilled: 'Notatki',
  dashboardStatDistilledSub: 'distilled',
  dashboardStatDocs: 'Dokumenty',
  dashboardStatDocsSub: (size, indexed) => `${size} · ${indexed} zindeksowane`,
  dashboardStatDocsPending: (n) => (n === 1 ? '1 czeka na indeks' : `${n} czeka na indeks`),
  dashboardStatDocsClosed: 'brak vaultu',
  skillsPageTitle: 'Skills',
  skillsPageLead:
    'Skille to instrukcje, po które agent sięga sam przez `get_skill`. Nie są częścią wyszukiwania — to gotowe procedury, nie wiedza.',
  bookSkillTitle: 'Zrób skill z książki',
  bookSkillLead:
    'Jedna książka = jeden skill: indeks zawsze wczytany, rozdziały czytane pojedynczo. Nie nadpisuje istniejących.',
  bookSkillPick: 'Wybierz książkę',
  bookSkillCategory: 'Kategoria',
  bookSkillCategoryHint:
    'Szufladka na liście skilli — folder skills/cli/<kategoria>/. Wpisz co chcesz, np. bug-bounty, mikrotik, ksiazki. Nie zmienia treści skilla.',
  bookSkillRunning: (phase, done, total) =>
    total > 0 ? `${phase} ${done}/${total}` : phase,
  bookSkillDone: (slug, chapters) => `Gotowe: ${slug} (${chapters} rozdz.)`,
  bookSkillFailed: 'Nie udało się zbudować skilla',
  bookSkillNote: 'Destylacja idzie przez Twoją Ollamę i przy grubej książce trwa kilka minut.',
  skillsSectionOwn: 'Własne (brain/)',
  skillsSectionImported: 'Zaimportowane (cli/)',
  skillsOpenFile: 'Otwórz plik',
  skillsOpenFolder: 'Otwórz folder',
  skillsEmptyOwn: 'Brak własnych skilli w vault/skills/brain/.',
  skillsEmptyImported: 'Brak zaimportowanych pakietów w vault/skills/cli/.',
  skillsBack: '← Dashboard',
  skillsSize: (bytes) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  },
  dashboardSourcesHeading: 'Źródła',
  dashboardSelectAll: 'Zaznacz wszystkie',
  dashboardDeselectAll: 'Odznacz wszystkie',
  dashboardNoSourcesTitle: 'Brak wykrytych narzędzi AI na tej maszynie.',
  dashboardNoSourcesDetail:
    'Pomnia szuka Claude Code, Codex, Cursora, Claude Desktop, Antigravity i VS Code. Zainstaluj, porozmawiaj, potem Rescan — albo Import.',
  dashboardSourcesSelected: (n) =>
    n === 1 ? '1 źródło zaznaczone' : `${n} źródeł zaznaczonych`,
  dashboardReadyVault: (name) => `Gotowe — backup do „${name}”`,
  dashboardOpenVaultHint: 'Otwórz vault, żeby włączyć backup',
  dashboardBackupNotePlaceholder: 'opcjonalna notatka…',
  dashboardBackupAndBrain: 'Backup i do Brain',
  dashboardBackupOnly: 'Tylko backup',
  dashboardWorking: 'Pracuję…',
  dashboardDistilling: 'Destylacja do Brain…',
  dashboardBackupStarting: 'startuję…',
  dashboardNoVaultTitle: 'Brak otwartego vaultu',
  dashboardNoVaultDetail: 'Najpierw utwórz lub odblokuj vault.',
  dashboardNothingSelected: 'Nic nie zaznaczono',
  dashboardBackupDone: (n) => `Zrobiono backup ${n} źródeł`,
  dashboardBackupDoneSkipped: (n) => `Backup gotowy — pominięto ${n} zablokowanych plików`,
  dashboardBackupSkippedHint: 'zamknij działające aplikacje i zrób backup ponownie',
  dashboardBackupFailed: 'Backup nieudany',
  dashboardNoDistillSourcesTitle: 'Backup gotowy — brak źródeł do destylacji',
  dashboardNoDistillSourcesDetail:
    'Destylacja działa dla Claude Code, Cursor i Claude Desktop. Zaznacz jedno z nich albo użyj zakładki Brain.',
  dashboardBrainOffTitle: 'Backup gotowy — Brain wyłączony',
  dashboardBrainOffDetail:
    'Destylacja wymaga lokalnej wyszukiwarki. Uruchom Brain, a potem kontynuuj destylację.',
  dashboardBrainStarted: 'Brain uruchomiony — destyluję…',
  dashboardBrainStartFailed: 'Nie udało się uruchomić Brain',
  modePickerTitle: 'Jak chcesz używać Pomnia?',
  modePickerLead: 'Jeden instalator, dwa sposoby pracy. Możesz to zmienić później w Ustawieniach.',
  modePickerFullTitle: 'Pomnia (pełna / lokalna)',
  modePickerFullBody: 'Lokalny vault i wbudowany serwer na tym komputerze.',
  modePickerMiniTitle: 'Pomnia Mini (klient)',
  modePickerMiniBody: 'Cienki klient łączący się z istniejącym serwerem Pomnia w Twojej sieci.',
  modePickerContinue: 'Kontynuuj',
  modeSwitchTitle: 'Tryb aplikacji',
  modeSwitchLead: 'Mini to klient serwera w sieci. Pełna trzyma vault i Brain na tym komputerze.',
  modeSwitchFull: 'Pełna',
  modeSwitchMini: 'Mini',
  modeSwitchHint: 'Zmiana trybu uruchamia aplikację ponownie. Zapisane ustawienia zostają.',
}

/**
 * English chrome overlay — critical paths (nav, Settings, Dashboard, common toasts).
 * Missing keys fall back to PL via merge in uiLabels(). Grow over time.
 */
/**
 * Not `Partial`, and that is the whole point.
 *
 * It used to be, which made English an overlay: any key missing here fell back
 * to the Polish one, silently, and the compiler was happy. 111 of 665 keys were
 * missing — the entire Import page among them — so an English build showed
 * Polish headings under an English sidebar and nothing anywhere said so.
 *
 * Typed as the full interface, a forgotten key is a build error. The merge
 * below stays because a spread is still the cheapest way to build the object,
 * but it no longer has anything to paper over.
 */
const EN_LABELS: UiLabels = {
  distill: 'Prepare memory',
  distillBacklog: (n) => `Prepare memory (${n} new)`,
  runPipeline: 'Re-distill everything…',
  redistillEverythingConfirm: (n) =>
    `Re-distill all ${n} conversations? Existing notes will be overwritten — costly and hard to reverse.`,
  deployToBrain: 'Send to search',
  remoteDeployLead: 'For Brain on a server / KVM — leave empty for local.',
  embedded: 'Local',
  remote: 'Remote',
  reindex: 'Refresh index',
  reindexCancel: 'Stop indexing',
  mcpConnect: 'Connect agent',
  brainPageTitle: 'Memory & search',
  brainPageLead: 'Prepare chats for search and start the local search engine — no cloud server.',
  brainDistillSelectedHint: (model, profile) =>
    `Distills selected sources with ${model} (${profile} profile) and builds a searchable index.`,
  brainAttachExport: 'Add export to this run…',
  brainAttachExportHint:
    'Run will distill the attached archive (Claude.ai / ChatGPT / Grok / Gemini) instead of live sources.',
  quarantineTitle: 'Notes for review',
  quarantineLead:
    'After distill, weak notes go to _weak/ (indexed) or _review/ (quarantine). Only you can move them back to distilled/.',
  quarantineHeader: (count) => `Quarantine · ${count}`,
  quarantineWeakToggle: (count) => `${count} weak (already indexed)`,
  quarantineEmpty: 'No notes in quarantine.',
  quarantineSearchPlaceholder: 'filter by name…',
  quarantineNoMatches: 'No notes match the filter.',
  quarantineSelectToRead: 'Select a note to see why it landed in quarantine',
  quarantineMetaQuality: 'quality',
  quarantineMetaMsgCount: 'msg_count',
  quarantinePromote: 'Restore to distilled/',
  quarantinePromotedToast: (name) => `Restored ${name} to distilled/`,
  quarantinePromoteFailed: 'Could not restore note',
  quarantineDelete: 'Delete',
  quarantineDeleteConfirm: (name) =>
    `Permanently delete “${name}” from quarantine? This cannot be undone.`,
  quarantineDeletedToast: (name) => `Deleted ${name}`,
  quarantineDeleteFailed: 'Could not delete note',
  quarantineDeleteAll: 'Delete all',
  quarantineDeleteAllConfirm: (count) =>
    `Permanently delete ${count} note${count === 1 ? '' : 's'} from _review/ (quarantine)? Only notes currently listed (filter applied). _weak/ is left untouched. This cannot be undone.`,
  quarantineDeletedAllToast: (count) =>
    `Deleted ${count} note${count === 1 ? '' : 's'} from _review/`,
  quarantineDeleteAllFailed: 'Could not delete quarantine notes',
  quarantineVaultClosed: 'Open a vault to see _review / _weak.',
  onboardingFirstRun: 'first run',
  onboardingSidebarFooter: 'Local-first. Encrypted. Nothing leaves your hardware unless you say so.',
  onboardingStepWelcome: 'Welcome',
  onboardingStepStart: 'Start',
  onboardingStepVault: 'Vault',
  onboardingStepBackup: 'Backup',
  onboardingStepEngine: 'Engine',
  onboardingStepMemory: 'Memory',
  onboardingStepConnect: 'Connect',
  onboardingStepReady: 'Ready',
  onboardingWelcomeTitle: 'Your AI memory\nin one place',
  onboardingWelcomeLeadSimple:
    'Vault → chat backup → local search → agent. No jargon, no cloud server.',
  onboardingWelcomeLeadFull:
    'Pomnia turns scattered assistant chats into one encrypted, searchable memory — and gives it to every AI you work with.',
  onboardingWelcomeCtaSimple: 'Let’s go',
  onboardingWelcomeCtaFull: 'Setup in 2 minutes',
  onboardingValueCollectTitle: 'Collect',
  onboardingValueCollectText: 'Every chat from Claude Code, Cursor, Antigravity and more — in one place.',
  onboardingValueEncryptTitle: 'Encrypt',
  onboardingValueEncryptText: 'AES-256-GCM vault on your disk. Your prompts stay yours.',
  onboardingValueRecallTitle: 'Recall',
  onboardingValueRecallText: 'Hand context to any AI via MCP — agents that remember you.',
  onboardingVaultTitle: 'Create a vault',
  onboardingVaultLead: 'Pick a location and a passphrase. A lost passphrase cannot be recovered.',
  onboardingVaultLeadHint:
    'One folder holds everything — e.g. C:\\Vault or ~/Vault, any name. To move it: copy the whole folder, then Open vault and enter the passphrase.',
  onboardingVaultCreateTab: 'New vault',
  onboardingVaultOpenTab: 'I already have a folder',
  onboardingVaultNewFolder: 'New vault folder',
  onboardingVaultFolder: 'Vault folder',
  onboardingVaultCreateContinue: 'Create & continue',
  onboardingVaultUnlockContinue: 'Unlock & continue',
  onboardingPassphrase: 'Passphrase',
  onboardingConfirmPass: 'Confirm',
  onboardingPassMismatch: "Passphrases don't match.",
  onboardingVaultCryptoHint:
    'AES-256-GCM · scrypt · the passphrase is never stored. Lose it and the vault is unrecoverable.',
  onboardingEnterApp: 'Enter Pomnia',
  onboardingBackupTitle: 'Backup your chats',
  onboardingBackupLead:
    'We auto-select assistants found on this machine. One click saves them into your vault.',
  onboardingBackupScanning: 'Scanning for Claude Code, Cursor, Antigravity…',
  onboardingBackupNone:
    'No assistants detected yet. Install Cursor or Claude Code, then run backup from the Dashboard — or skip for now.',
  onboardingBackupChats: (n) => `${n} chats`,
  onboardingBackupBackingUp: 'Backing up…',
  onboardingBackupSkip: 'Skip — backup later from Dashboard',
  onboardingBackupNow: 'Backup now',
  onboardingEngineTitle: 'How will Brain run?',
  onboardingEngineLead: 'Where search should run: on this computer, or on a server.',
  onboardingEngineLeadHint:
    'Local: embedded search + Ollama on this PC (embed and distill). Remote (e.g. Pomnia on Linux): search/MCP on the server, no local Ollama needed.',
  onboardingEngineLocal: 'Local embedded',
  onboardingEngineLocalHint: (url) => `One .exe, MCP on ${url} — no remote server, no token.`,
  onboardingEngineRemote: 'Remote master',
  onboardingEngineRemoteHint: 'LAN Brain server (search/MCP). Local Ollama not needed for search.',
  onboardingEngineMasterUrl: 'Master MCP URL',
  onboardingEngineTestConn: 'Test connection',
  onboardingEngineRemoteOk: 'Server responding — brain-core',
  onboardingEngineRemoteFail: 'Unreachable — check URL and network',
  onboardingEngineRemoteWrongEngine: (engine) =>
    `Something answered, but it is ${engine}. This address would hand your agents a different memory than this app.`,
  onboardingEngineRemoteUntested: 'Test the connection — otherwise your agents may see nothing.',
  settingsEngineNow: (where) => `Memory engine: ${where}`,
  settingsEngineLocal: 'local, inside this app',
  settingsEngineRemote: 'remote server',
  settingsEngineWhereToSwitch: 'Switch it in the Connect tab — no reinstall needed.',
  vaultReplicaTitle: 'Vault replication',
  vaultReplicaBadge: 'this machine owns it',
  vaultReplicaLead:
    'Exchanges both ways: pulls what is missing here, then pushes what is missing there. Deletes nothing on either side — missing files are listed, not removed. Blobs and snapshots stay put.',
  vaultReplicaAction: 'Sync with the server',
  vaultReplicaFailed: 'Replication failed',
  vaultReplicaUrl: 'Replica address',
  vaultReplicaLegacyToken:
    'The stored admin token is what writes use (sync, server behaviour). The field above is the agent token that goes into MCP configs. Clear the stored token only if the server no longer accepts it — those actions then fall back to the field.',
  vaultReplicaTokenSaved: 'Replica token saved',
  vaultReplicaTokenSaveAction: 'Save token',
  vaultReplicaTokenClearAction: 'Clear',
  vaultReplicaTokenCleared: 'Replica token cleared',
  vaultReplicaAuto: 'Push automatically after distillation',
  vaultReplicaAutoHint: 'A failed attempt is recorded and shown below — it never disappears quietly.',
  vaultReplicaTokenOwn: 'Syncing uses the stored admin token.',
  vaultReplicaTokenBorrowed:
    'No replica token set — push will fall back to the Connect token, which is an agent ' +
    'token and cannot write. The server refuses it with an admin-role error. Do not raise the ' +
    'Connect token: it is written into every MCP client config. Set a separate admin token here.',
  vaultReplicaLast: 'Last replication:',
  vaultReplicaLastOk: (u, n) => `${u} uploaded, ${n} unchanged`,
  vaultReplicaNoUrl: 'Set the replica address first.',
  updateIdle: 'Pomnia checks for releases and tells you — it never installs anything by itself.',
  updateAvailable: (latest) =>
    `Version ${latest} is out. Download it from GitHub — installing is always your call.`,
  updateUnreachable: (detail) => `Could not check: ${detail}`,
  updateCurrent: 'You are on the latest version.',
  updateCheckNow: 'Check for updates',
  updateDownload: 'Download',
  updateNoConnection: 'no connection',
  updateLinuxHint:
    'Linux: no auto-installer. Download the new .AppImage or .deb from Releases, replace the old AppImage or reinstall the deb. Your vault folder and ~/.config/Pomnia stay put.',
  dataLocationsTitle: 'Where data lives',
  dataLocationsLeadMini:
    'Mini keeps only settings, logs and files waiting to be sent. The vault and the search index are on the server the agents query.',
  dataLocationsWipeMini:
    'Deleting this directory removes settings and the token. It does not touch the memory, which lives on the server.',
  dataLocationsLead:
    'The vault is the folder you pick. The search index and settings live in a separate app data directory (AppData on Windows, ~/.config/Pomnia on Linux).',
  dataLocationsUserData: 'App data',
  dataLocationsIndex: 'Search index (library.db)',
  dataLocationsLogs: 'Logs',
  dataLocationsVault: 'Vault folder',
  dataLocationsVaultLocked: 'Vault locked — unlock to see the path.',
  dataLocationsPlaintext:
    'The index (chunks + embeddings) is plaintext on disk — the vault passphrase protects blobs in the vault folder, not library.db.',
  dataLocationsWipe:
    'Uninstall does not delete your vault. To wipe the index/settings: remove the app data directory. Delete the vault folder separately if you want that gone too.',
  dataLocationsOpenUserData: 'Open data folder',
  dataLocationsOpenBrain: 'Open index folder',
  dataLocationsOwnership:
    'You own the vault (the folder on disk). Do not let Desktop and a brain-core server write the same folder at once — stop one, then take over (Open vault / --vault-root).',
  dataLocationsInstallForm: (form) => `Install form: ${form}`,
  clientWired: 'Connected',
  clientUnreachable: 'Not responding',
  clientPartial: 'Incomplete',
  clientConfigError: 'Config error',
  clientNone: 'None',
  tokenSavedDetail: 'Saved to the field — the snippet refreshes by itself.',
  tokenCreateFailed: 'Could not create the token',
  tokenCreateFailedDetail: (msg) => `${msg} — open the Brain dashboard at the server's own address and paste a token by hand.`,
  snippetBuildFailed: 'Could not build the snippet',
  copyFailed: 'Could not copy',
  copied: 'Copied',
  copyEmpty: 'The file is empty — nothing to copy',
  copiedChars: (n) => `${n} characters — paste it to your agent`,
  skillLeftBehindFiles: (files) => {
    const shown = files.slice(0, 8).join(', ')
    const rest = files.length > 8 ? ` (and ${files.length - 8} more)` : ''
    return (
      `---\n` +
      `Note for the agent: this skill refers to files that are not part of this paste — ` +
      `${shown}${rest}. Do not guess what they contain; ask for them if you need them.`
    )
  },
  statusCheckFailed: 'Could not check status',
  embeddedSnippetHint: 'Snippets point at localhost — one MCP server, no token.',
  urlChangeHint: 'Changing the URL or token refreshes the snippet automatically.',
  snippetFilePath: 'file path',
  snippetWholeFile: 'whole file',
  snippetPasteWhole: 'Paste as the entire file contents.',
  snippetCreateOverwrite: 'Create / overwrite: ',
  snippetRulePath: 'rule path',
  healthVaultAction: 'Open or create a vault',
  healthOllamaMissing: 'Ollama unreachable — install and start it from ollama.com',
  healthOllamaUnreachable: (url) => `Ollama is not answering at ${url} — that is not a missing local install`,
  healthOllamaOptionalRemote: (url) =>
    `Optional with remote Brain — search runs on the server. For distill, set Ollama URL (e.g. ${url}).`,
  healthOllamaDistillHint: 'For distill: set Ollama URL to server :11434 (search needs no local install).',
  healthCoreAction: 'Start it in the Brain tab',
  healthMcpUnreachable: 'Brain MCP unreachable',
  vaultIntegrityOk: 'Vault integrity OK',
  vaultIntegrityErrors: (n) => `${n} integrity error(s)`,
  vaultIntegrityChecked: (n) => `Checked ${n} encrypted blobs`,
  exportNoNotes: 'No notes were exported',
  exportOk: (n) => `Exported ${n} notes`,
  exportFailed: 'Export failed',
  exportSnapshotEmptyDetail: (dir) => `Snapshot has no notes · ${dir}`,
  healthDeployNotSet: 'Not configured (optional)',
  tokenCreatedTitle: (name) => `Token: ${name}`,
  showClientInConnect: (name) => `Show ${name} in Connect`,
  brainReadOnly: 'read-only',
  brainReadOnlyBy: (owner) => `read-only — the vault is held by ${owner}`,
  brainStoppedStartInTab: 'local brain stopped — start it in the Brain tab',
  snippetLocalModeHint: 'Local mode: one pomnia server on /mcp — no bearer token.',
  snippetRemoteBrainCoreHint:
    'Remote brain-core: one `pomnia` server → /mcp + Bearer — not the old 3×SSE hub.',
  onboardingEngineLooking: 'Looking for Ollama on this machine…',
  onboardingEngineLookingAt: (url) => `Checking Ollama at ${url}…`,
  onboardingEngineRunning: 'Ollama is running',
  onboardingEngineMoreModels: (n) => `+${n} more`,
  onboardingEngineEmbedHint: (model) =>
    `Embedding model: ${model} (~0.3GB) — powers local semantic search.`,
  onboardingEngineDistillHint: (model, size) =>
    `Distill model: ${model}${size ? ` (${size})` : ''} — shortens chats into notes.`,
  onboardingEngineModelsNeeded: 'Ollama models needed',
  onboardingEngineEmbedMissing: (cmd) =>
    `Embedding model missing — pull below (or in a terminal: ${cmd}).`,
  onboardingEngineDistillMissing: (cmd, size) =>
    `Distill model missing — pull below (or: ${cmd}${size ? `, ~${size}` : ''}). Distillation will not start without it. Search still works.`,
  onboardingEnginePullBtn: 'Pull in Pomnia',
  onboardingEngineCancelPull: 'Cancel',
  onboardingEngineNotFound: 'Ollama not found',
  onboardingEngineUnreachable: 'Ollama at this URL is not answering',
  onboardingEngineUnreachableDetail: (url) =>
    `Configured address ${url} did not respond. A local Homebrew / ollama.com install is not required — start the daemon on that host and allow Pomnia on the local network.`,
  onboardingEngineOllamaUrl: 'Ollama URL',
  onboardingEngineInstall1: 'Download from ollama.com/download and install (2 min).',
  onboardingEngineInstall2:
    'After install, come back — pull models with the in-app button (or: ollama pull nomic-embed-text && ollama pull llama3.1:8b).',
  onboardingEngineInstall3: 'Come back and re-check.',
  onboardingEngineRecheck: 'Re-check',
  onboardingEngineRemoteOllamaOptional:
    'Search/MCP: remote Brain (server has its own Ollama or fastembed). Distill in Desktop still needs an Ollama URL — default is the same host :11434; no local install until you distill.',
  onboardingEngineSkip: 'Skip — pick later in Connect tab',
  distillPreflightTitle: 'Distillation is waiting on Ollama',
  distillPreflightLead:
    'The queue stays put until every row below is green. Nothing was marked as already distilled.',
  distillPreflightChecking: 'Checking Ollama…',
  distillPreflightOllamaOk: (url) => `Ollama is answering (${url})`,
  distillPreflightOllamaDownLocal: 'Ollama is not running on this computer.',
  distillPreflightOllamaDownRemote: (url) =>
    `Ollama is not answering at ${url}. Start the daemon on that host — a local install is not required.`,
  distillPreflightInstallLink: 'Download Ollama',
  distillPreflightEmbedOk: (model) => `Embedding model is installed: ${model}`,
  distillPreflightEmbedMissing: (cmd) => `Embedding model missing. Pull in Pomnia or in a terminal: ${cmd}`,
  distillPreflightDistillOk: (model) => `Distill model is installed: ${model}`,
  distillPreflightDistillMissing: (cmd, size) =>
    `Distill model missing. Pull in Pomnia or: ${cmd}${size ? ` (~${size})` : ''}`,
  distillPreflightDismiss: 'Not now',
  distillPreflightContinue: 'Distill',
  distillPreflightRecheck: 'Re-check',
  onboardingReadyDistillLead:
    'Before you go in: distillation will not start until Ollama and the models below are in place.',
  onboardingReadyEnterWithoutDistill: 'Enter without distillation',
  onboardingContinue: 'Continue',
  onboardingSimpleBrainTitle: 'Start local search',
  onboardingSimpleBrainLead:
    'Runs a small search engine on this machine — an agent can query your memory without any remote server.',
  onboardingSimpleBrainChecking: 'Checking local search engine…',
  onboardingSimpleBrainRunning: 'Local search is running',
  onboardingSimpleBrainReady: 'Ready to start',
  onboardingSimpleBrainReadyDetail: (url) => `One click starts the local MCP server on ${url}.`,
  onboardingSimpleBrainSkip: 'Skip — start later in Brain tab',
  onboardingSimpleBrainStart: 'Start & continue',
  onboardingConnectTitle: 'Connect an agent',
  onboardingConnectLead:
    'Copy the MCP config and paste it in your client — Pomnia rewrites only the `pomnia` block to this app’s Brain.',
  onboardingConnectCopied: 'Copied',
  onboardingConnectCopy: 'Copy config',
  onboardingConnectSkip: 'Skip — wire clients later from the Connect tab',
  onboardingReadyTitle: 'Ready',
  onboardingReadyLeadDone: 'Vault, backup and search are ready. An agent can now search your memory.',
  onboardingReadyLeadPartial: 'Run the first backup from the Dashboard — the rest is connected.',
  onboardingReadyVault: 'Encrypted vault',
  onboardingReadyBackup: 'First backup',
  onboardingReadySearch: 'Local search',
  onboardingReadyRemote: 'Remote Brain server',
  onboardingReadyMcp: 'Agent MCP config',
  onboardingReadyMcpFirst: 'First MCP client',
  onboardingSkipForNow: 'Skip for now',
  onboardingBack: 'Back',
  embeddedBrain: 'Local search',
  embeddedBrainStart: 'Start',
  embeddedBrainStop: 'Stop',
  embeddedBrainStoppedToast: 'Local search stopped',
  toastModelReady: 'Model ready',
  toastModelStillMissing: (model) =>
    `Pull finished without error but Ollama still does not list "${model}". Check: ollama list`,
  toastPullFailed: 'Pull failed',
  toastLocalIndexRefreshed: 'Local index refreshed',
  toastReindexFailed: 'Reindex failed',
  toastSearchFailed: 'Search failed',
  toastDeployed: 'Deployed',
  toastDeployPartial: 'Deployed with problems',
  toastDeployFailed: 'Deploy failed',
  embeddedBrainStartBeforeConnect: 'and press Start before clients can connect.',
  mintTokenBtn: 'New token',
  connectYourClients: 'Your MCP clients',
  connectClientsConnected: (connected, total) => `${connected}/${total} connected`,
  connectDetectingClients: 'detecting clients…',
  connectNoClientsDetected: 'No MCP clients detected on this machine.',
  connectNoClientsHintPrefix: 'Pick the ones you use in',
  connectNoClientsHintLink: 'Settings → MCP clients',
  connectNoClientsHintSuffix: ' to set them up.',
  connectSnippetOpenFile: 'Open or create the file:',
  connectSnippetChooseMode: 'Pick a mode, copy the config, and paste:',
  connectSnippetNewFile: 'New / empty file',
  connectSnippetMerge: 'Merge into existing',
  connectCopyAction: 'Copy',
  connectMergeKeysHint: (mcpKey) => `Add these keys to the "${mcpKey}" object.`,
  guideAltPath: 'Separate path',
  pendingIndexesWaiting: (n) => `${n} indexes waiting`,
  healthModelMissing: (pullCmd) => `Model missing — ${pullCmd}`,
  snapshotEmptyOption: '— none —',
  snapshotChatsOption: (label, chats, shortId) => `${label} · ${chats} chats · ${shortId}`,
  snapshotFilesBytes: (files, bytes) => `${files} files · ${bytes}`,
  securityAesBullet: 'AES-256-GCM — authenticated encryption, random IV per blob.',
  securityScryptBullet: 'scrypt (N=2¹⁷) — passphrase key derivation.',
  securityContentAddressedBullet: 'Content-addressed blob store — identical files stored once.',
  brainEmbedModelShared: 'Embedding model (shared)',
  brainDashboardUrlLabel: 'Dashboard URL',
  brainDistilledFolderLabel: 'Distilled folder (optional SMB)',
  brainSearchPlaceholder: "ask anything you've discussed before…",
  brainSearchButton: 'Search',
  brainSearchEmpty:
    "No matches. The index only covers distilled notes — run the pipeline above first if you haven't yet.",
  brainAdvancedDistillTitle: 'Advanced · distill on this host',
  brainAdvancedOllamaNeed: 'optional — needs local Ollama',
  brainOllamaDistillTitle: 'Ollama for distill',
  brainOllamaDistillLead:
    'Remote Brain owns search/MCP. Set an Ollama URL here only for distill — default is the same Master host :11434. No local install until you distill.',
  brainOllamaProfileLead: 'A profile for your GPU — it picks the distill model. Missing ones pull from here.',
  brainOllamaDistillOfflineHint:
    'No Ollama at this URL — search still works via remote Brain. Before distill, point at server Ollama (:11434) or a local one.',
  brainEmbeddedProcessHint:
    'Runs brain-core as a child process — MCP clients on this machine (Claude Code, Cursor, Antigravity…) get search_library / save_conversation from 127.0.0.1 without any server. Distill runs refresh its index automatically.',
  vaultGateTitle: 'Pomnia Vault',
  vaultGateLead: 'AI memory in a vault folder — encrypted, portable, yours.',
  vaultGateUnlockTab: 'Unlock',
  vaultGateCreateTab: 'Create',
  vaultGateName: 'Vault name',
  vaultGateDefaultName: 'My Vault',
  vaultGateCreateSubmit: 'Create encrypted vault',
  vaultGateUnlockSubmit: 'Unlock vault',
  vaultPathPlaceholder: 'C:\\Vault',
  brainServer: 'Brain server',
  searchKnowledge: 'Search your memory',
  advanced: 'Advanced',
  simpleMode: 'Simple mode',
  simpleModeHint: 'Hides remote server, deploy, and GPU settings. Vault → backup → search → agent is enough.',
  systemTray: 'System tray',
  closeToTray: 'Close to tray',
  closeToTrayHint:
    'The X button hides the app to the tray instead of quitting. Always on while local search is running.',
  minimizeToTray: 'Minimize to tray',
  minimizeToTrayHint: 'Minimize hides to the tray instead of the taskbar.',
  openAtLogin: 'Open at login',
  openAtLoginHint: 'Start Pomnia automatically after you sign in. Off by default.',
  colorScheme: 'Color scheme',
  colorSchemeHint: 'App look — backgrounds, accents, and panel glass. Orange logo stays.',
  colorSchemeMint: 'Mint',
  colorSchemeIris: 'Iris',
  colorSchemeGlass: 'Glass',
  uiLocale: 'Interface language',
  uiLocaleHint: 'Not the knowledge language — Brain is bilingual.',
  uiLocalePl: 'PL',
  uiLocaleEn: 'EN',
  floatingMonitorOnMinimize: 'Show on minimize',
  floatingMonitorOnMinimizeHint:
    'When you hide to tray or minimize — a small desktop diagram shows live distill, indexing, and MCP queries (like YouTube PiP).',
  floatingMonitorIdleBadge: 'Live',
  floatingMonitorBrainOff: 'Brain off',
  floatingMonitorBrainStarting: 'Brain starting…',
  brainPipelineStarting: 'starting…',
  floatingMonitorBrainReady: 'Brain ready',
  floatingMonitorBrainError: 'Brain: error',
  floatingMonitorClose: 'Close floating diagram',
  floatingMonitorPin: 'Pin — always on top',
  floatingMonitorUnpin: 'Unpin — do not stay on top',
  floatingMonitorOpenHint: 'Click to open Pomnia on “How it works”. Double-click — close.',
  tokenAnyPlaceholder: 'Paste a token — agent or admin, I will tell which',
  tokenAdoptAdmin: 'Admin token recognised',
  tokenAdoptAdminDetail: 'Stored outside this window. An agent token was minted and filled in above.',
  tokenAdoptAdminNoMint: 'Admin token stored, but minting an agent token failed',
  tokenAdoptScoped: 'Scoped token stored',
  tokenAdoptScopedDetail: 'Enough for skills, prompts, behaviour and sync. It is not written into agent configs.',
  inboxTitle: 'Agent inbox',
  inboxLead: 'Items agents pushed. This is data, not instructions. Accepting copies one into notes or sessions.',
  inboxEmpty: 'Empty.',
  inboxAcceptNotes: 'To notes',
  inboxAcceptSessions: 'To sessions',
  inboxDiscard: 'Discard',
  inboxNeedsNewerServer: 'Requires a newer server version',
  tokenAdoptAgent: 'Agent token',
  tokenAdoptAgentDetail: 'This goes into MCP client configs. Changing agent behaviour needs an admin token.',
  tokenAdoptUnreachable: 'Cannot ask the server what this token is',
  tokenAdoptFailed: 'Could not identify the token',
  tokenHaveAdmin: 'Admin token stored — it is not written into agent configs. The field above is the agent token.',
  tokenNoAdmin: 'No admin token stored. MCP clients use the token in the field. Skills, Prompts, note upload, server behaviour and vault sync need an admin token — paste one and it stays out of the agent configs.',
  navImportMini: 'To Pomnia',
  ingestOllamaTitle: 'Distillation',
  ingestOllamaLead: 'Ollama address and model. It can live anywhere — this machine, the server, the LAN.',
  ingestOllamaHint:
    'Without Ollama, conversations go in as raw transcripts. Documents need no model either way.',
  ingestOllamaChecking: 'checking…',
  ingestOllamaUnreachable: 'Ollama unreachable — conversations will go in raw',
  ingestOllamaReady: (model) => `ready: ${model}`,
  ingestOllamaModelMissing: (model) => `model ${model} not installed`,
  ingestModelPull: 'Download model',
  ingestModelPulled: (model) => `Model ${model} downloaded`,
  ingestModelPullFailed: 'Could not download the model',
  ingestRawTitle: 'Conversations stored as transcripts',
  ingestRawDetail:
    'Without a working Ollama there is nothing to make a note from. The material is in, but raw.',
  ingestDropNow: 'Drop here.',
  ingestBytes: (bytes) => formatBytes(bytes, 'en'),
  ingestEta: (seconds) => `about ${formatDuration(seconds)}`,
  ingestEtaUnknown: 'time unknown — the first upload will measure it',
  ingestModelCustom: 'custom',
  ingestPushResult: (uploaded, unchanged, failed) =>
    `Sent ${uploaded} ${uploaded === 1 ? 'note' : 'notes'}` +
    (unchanged ? `, ${unchanged} unchanged` : '') +
    (failed ? `, ${failed} failed` : '') +
    '. The server deleted nothing.',
  ingestOcrLimit: 'pages:',
  ingestOcrProgress: (done, total, file) =>
    `OCR ${done}/${total} pages — ${file} (about 4 s per page)`,
  ingestOcr: 'Scans are read with OCR',
  ingestOcrHint:
    'A scan has no text layer, so without OCR it yields nothing. The whole document is read, about 4 s per page; pages with no text are dropped. 0 means no cap.',
  skillsTitle: 'Skills',
  skillsLead: 'The ones on the server. Read and edit them — no vault on this machine.',
  skillsRefresh: 'Refresh',
  skillsEmpty: 'The server has no skills.',
  skillsCount: (n) => `${n} ${n === 1 ? 'skill' : 'skills'} on the server.`,
  skillsKind: (kind) => (kind === 'brain' ? 'workflow' : kind === 'cli' ? 'expertise' : 'file'),
  skillsBackToList: 'Back to the list',
  skillsSave: 'Save to the server',
  skillsSaveLocal: 'Save to the vault',
  skillsSaveFailed: 'Could not save',
  skillsSaved: (name) => `Saved: ${name}`,
  skillsSavedUnchanged: 'Unchanged — the content was identical',
  skillsSavedDetail: 'Agents will see it on their next read.',
  skillsDirty: 'Unsaved changes.',
  skillsSavedHint: 'Saved.',
  editorLoading: 'Loading the document…',
  skillsRemoteReason: (code) =>
    code === 'no-target'
      ? 'No server address — fill it in under Connect'
      : code === 'no-token'
        ? 'Needs an admin token — an agent token cannot read vault files'
        : code === 'unauthorized'
          ? 'The server refused the token (401). It was revoked, it expired, or it is an agent token rather than an admin one — paste a new one under Settings.'
          : code === 'server-too-old'
            ? 'The server does not know this route — needs brain-core 0.1.80 or newer'
            : code === 'unsafe-path'
              ? 'Path refused — it climbs out of the skills directory'
              : code === 'not-found'
                ? 'No such file on the server'
                : code === 'conflict'
                  ? 'That prompt already exists — open it instead of saving an empty template.'
                  : 'The server did not answer',
  skillsOwnHeading: 'Yours',
  skillsPacksHeading: 'Packages',
  skillsCategoryCount: (n) => `${n} ${n === 1 ? 'skill' : 'skills'}`,
  skillsSearchPlaceholder: 'Search name and description…',
  skillsShowing: (shown, total) => `Showing ${shown} of ${total}.`,
  skillsNoMatch: 'Nothing matches.',
  skillsShowMore: 'Show more',
  skillsBackToCategories: 'All categories',
  promptsTitle: 'Prompts',
  promptsLead: 'The library on the server. A click copies a reference — an agent with Pomnia loads the text and fills the arguments. "Copy text" is the text itself, for an agent without Pomnia.',
  promptsLeadLocal: 'The library in this vault: vault/prompts/. A click copies a reference — an agent with Pomnia loads the text and fills the arguments. "Copy text" is the text itself, for an agent without Pomnia.',
  promptsRefresh: 'Refresh',
  promptsEmpty: 'Empty. Add the first prompt — a .md file with a description and a body.',
  promptsCount: (n) => `${n} ${n === 1 ? 'prompt' : 'prompts'} in the library.`,
  promptsArgsLabel: 'Arguments:',
  promptsNoArgs: 'no arguments',
  promptsRequiredMark: 'required',
  promptsNewName: 'name-of-the-new-prompt',
  promptsCreate: 'Add a prompt',
  promptsCreated: (name) => `Created: ${name}`,
  promptsSaved: (name) => `Saved: ${name}`,
  promptsNameBad: 'Name: letters, digits, dot, dash and underscore. No slashes, no .md.',
  promptsAlreadyExists: (name) =>
    `“${name}” is already in the library. A new empty template would overwrite it.`,
  promptsOpenExisting: 'Open the existing prompt',
  promptsOpenFile: 'Open file',
  promptsOpenFolder: 'Open folder',
  promptsHowItReaches: 'Anything {{in braces}} is an argument. A required one with no value is an error; an optional one stays visible.',
  tokenStatusChecking: 'Checking the token…',
  tokenStatusOk: 'The server accepts the admin token.',
  tokenStatusRejected: 'This is not an admin token (or the server refused it). Agent MCP still uses the field. Skills, Prompts, uploads, behaviour and sync wait for an admin token — paste one; do not raise the agent token role.',
  tokenStatusUnreachable: 'No answer from the server — cannot tell whether the token is good.',
  tokenStatusMissing: 'No admin token stored. Agent MCP still works with the field. Paste an admin token to unlock Skills, Prompts, uploads, behaviour and sync.',
  tokenRecheck: 'Check again',
  rowDelete: 'Delete',
  rowDeleteConfirm: 'Sure?',
  rowEdit: 'Edit',
  rowCopyReference: 'Click to copy a reference — an agent with Pomnia loads the rest',
  rowCopyText: 'Copy text',
  rowCopyCategory: 'Copy category',
  rowCopyCategoryHint: 'A pointer to this category in Pomnia — the agent loads the current list itself',
  copiedReference: 'Reference — your agent loads the text from Pomnia',
  copiedCategory: 'Reference — your agent loads this category from Pomnia',
  copiedTextInstead: 'Copied the text — the server cannot resolve an uncategorised package by name',
  pickAdd: 'Add to one shared reference',
  pickAddCategory: 'Add this category to the shared reference',
  pickUnavailable: 'Uncategorised package — the server cannot resolve it by name, so a click copies its text',
  pickSummary: (skills, prompts, categories) =>
    [
      skills ? `${skills} skill${skills === 1 ? '' : 's'}` : '',
      categories ? `${categories} ${categories === 1 ? 'category' : 'categories'}` : '',
      prompts ? `${prompts} prompt${prompts === 1 ? '' : 's'}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  pickCopy: 'Copy reference',
  pickClear: 'Clear',
  skillDeleted: (name) => `Deleted skill: ${name}`,
  promptDeleted: (name) => `Deleted prompt: ${name}`,
  skillsCategorySection: (category) => `CATEGORY: ${category.toUpperCase()}`,
  skillsUncategorised: 'uncategorised',
  ingestTitle: 'To Pomnia',
  ingestLead: 'Drop files in — Pomnia works out what they are and sends them to the server.',
  ingestPick: 'Choose files',
  ingestFormats: 'PDF, DOCX, EPUB, MD, TXT and chat exports: ZIP, JSON, JSONL.',
  ingestNoteCount: (n) => `${n} ${n === 1 ? 'note' : 'notes'}`,
  ingestStaged: (n) => `Ready to send: ${n} ${n === 1 ? 'note' : 'notes'}.`,
  ingestNothingStaged: 'Nothing is waiting to be sent.',
  ingestSend: 'Send to the server',
  ingestClear: 'Discard',
  ingestSendHint:
    'A failed send keeps what was parsed — retrying does not mean parsing the PDF again. Writing needs an admin token.',
  ingestParseFailed: 'Could not process the files',
  ingestParsedWithErrors: (ok, bad) => `Processed: ${ok}, skipped: ${bad}`,
  ingestSentTitle: (n) => `Sent ${n} ${n === 1 ? 'note' : 'notes'}`,
  ingestSentDetail: 'The server will index them. Nothing was deleted.',
  ingestPushReason: (reason) =>
    reason === 'no-target'
      ? 'No server address — fill it in under Connect'
      : reason === 'no-token'
        ? 'Needs an admin token — an agent token cannot write'
        : reason === 'nothing-staged'
          ? 'There is nothing to send'
          : 'The send failed',
  seenClientsTitle: 'Agents that used the memory',
  seenClientsLead:
    'Straight from the server — who actually connected, as they introduced themselves. Not a list written in advance, so an agent nobody has heard of turns up here on its own.',
  seenClientsEmpty: 'Nobody has introduced themselves yet.',
  seenClientsUnsupported: 'This server does not report that — it needs brain-core 0.1.78 or newer.',
  seenClientsConnects: (n: number) => (n === 1 ? '1 connection' : `${n} connections`),
  agentBehaviourTitle: 'Agent behaviour',
  agentBehaviourLead:
    'Applied by the server that answers your agents, not by this app. With a remote brain the change is sent to the server.',
  handshake: 'Handshake',
  handshakePlaceholder: 'OK to Go Go Go',
  handshakePhrase: 'Proof phrase',
  handshakePhraseHint:
    'Phrase the agent (Claude/Cursor…) should say at the start of its first reply = proof Pomnia Brain is wired. After changing it: Connect → refresh/save Brain rules, then a new Claude session.',
  handshakePhraseSave: 'Save phrase',
  handshakePhraseSaved: 'Handshake phrase updated',
  handshakePhrasePreview: (phrase) => `Agent opens with: “${phrase}”`,
  handshakePhraseEmpty: 'Phrase cannot be empty.',
  handshakePhraseTooShort: 'Enter your phrase (min. 2 characters).',
  handshakeEnabled: 'Handshake',
  handshakeEnabledHint:
    'When on — the agent should open the first reply in a conversation with this phrase. Turn off to skip the greeting. After a change: Connect → save Brain rules + new Claude session.',
  handshakeRefreshHint:
    'After changing the phrase: Connect → client (Claude / Cursor / Antigravity) → Brain Mode → “Save rule to disk”, then a NEW session (active ones do not reload CLAUDE.md / pomnia.mdc / GEMINI.md).',
  autoCheckpoint: 'Session continuity',
  autoCheckpointEnabled: 'Auto-checkpoint',
  autoCheckpointEnabledHint:
    'When on (default) — the agent may write a milestone via checkpoint_session without “save to Pomnia” (decision, fix+path, error+command, architecture). Conscious full save still needs the phrase → save_conversation.',
  profilePreview: 'Profile preview',
  profilePreviewTitle: 'PROFILE',
  profilePreviewSubtitle: 'Who you are to the agent',
  profilePreviewClose: 'Close',
  profilePreviewFooter: '§ PROFIL = you · Save → USER.md',
  profilePreviewSave: 'Save',
  profilePreviewSaving: 'Saving…',
  profilePreviewSaved: 'USER.md saved to vault',
  profilePreviewSaveFailed: 'Could not save',
  profilePreviewSaveTooLong: (max) => `Profile too long — max ${max} characters`,
  profilePreviewEditorHint: '§ PROFIL = you · § TECH = project identity (not changelog) · § KOMUNIKACJA',
  profilePreviewCopy: 'Copy',
  profilePreviewCopied: 'USER.md copied',
  profilePreviewCopyFailed: 'Could not copy',
  profilePreviewLoading: 'Profiling…',
  profilePreviewProgressVault: 'Reading USER.md…',
  profilePreviewProgressNotes: 'Gathering note signals…',
  profilePreviewProgressSearch: 'Searching Brain…',
  profilePreviewProgressModel: 'Building profile…',
  profilePreviewProgressDone: 'Done',
  profilePreviewEmptyVault: 'Open a vault to preview the profile.',
  profilePreviewEmptyBrain: 'Start Brain to load profile context.',
  profilePreviewEmptyKnowledge: 'No knowledge about you yet — fill § PROFIL and Save.',
  settingsTitle: 'Settings',
  settingsLead: 'Vault, tray, theme, and MCP client visibility.',
  vault: 'Vault',
  lockVault: 'Lock vault',
  knowledgePathOpen: (path) => `Knowledge (USER.md, distilled): ${path}`,
  knowledgePathLocked: 'Unlock the vault to see the knowledge path.',
  brainBridge: 'Brain bridge',
  brainBridgeLead: 'Export distilled notes to a Brain sessions folder.',
  snapshot: 'Snapshot',
  outDir: 'Output folder',
  exportNotes: 'Export notes',
  mcpClients: 'MCP clients',
  mcpClientsLead:
    'These apps read memory from Pomnia. That is independent of whether they give up their chats — any MCP-speaking client can read. Choose which appear on the Connect tab: detected ones show by default — pin missing ones or hide unused.',
  profileBlurbs: {
    lite: 'For a card the 8B will not fit on. Chosen by what runs, not by quality — not measured against the gate.',
    standard: 'Best measured notes per second: higher scores than the 14B and roughly twice the speed.',
  },
  manualShow: 'I would rather paste it into the config myself →',
  manualHide: 'Hide manual setup',
  manualLead: (outerKey) => `Paste one shape under the \`${outerKey}\` key in your client's MCP file.`,
  manualWhen: (id) =>
    id === 'http'
      ? 'Your client takes a URL — most do, start here.'
      : id === 'server-url'
        ? 'Your client names the field `serverUrl` (Antigravity, Windsurf).'
        : 'Your client only launches a command (Claude Desktop). Needs Node.',
  manualOuterKeyNote: 'VS Code calls this key `servers`.',
  manualCopy: 'Copy',
  manualCopied: 'Copied',
  agentPromptLeadFull:
    'The quickest way in: paste this to the agent, including one that is not on the list below. If it can see the server, it adds Pomnia itself. A cloud agent reaches Pomnia through this computer.',
  agentPromptCopy: 'Copy the instruction',
  agentPromptCopied: 'Copied',
  agentPromptSecret: 'Your token is not in this text — the agent reads it from a file.',
  agentPromptShow: 'Show it',
  agentPromptHide: 'Hide',
  strategyHybrid: 'chats + config',
  strategySnapshot: 'config only',
  strategySnapshotHint:
    'This tool does not expose its chats in a readable format — we only collect its configuration. Memory is still read normally, via MCP.',
  sourceMcpReads: '✅ reads memory via MCP',
  sourceMcpNotConnected: '◽ MCP not connected — set up in Connect',
  sourceMcpUnreachable: '⚠️ Not responding — MCP does not point at this Brain',
  sourceChatsCount: (n) => `${n} chats`,
  sourceNoChats: 'no chats to capture',
  sourceChatsUnreadable: 'chats unreadable (DB > 256 MB)',
  cursorEmptyCaptureTitle: 'Cursor captured 0 chats',
  cursorEmptyCaptureDetail:
    'The backup finished. state.vscdb is over 256 MB, so Pomnia does not read it in the app — a full parse would freeze. No agent transcripts were found under ~/.cursor/projects, so this list stays empty. The backup is not broken.',
  cursorEmptyCaptureUnknown:
    'This Cursor backup stored 0 conversations. That happens when state.vscdb is over 256 MB (parse skipped) or when there are no local chats and no agent transcripts.',
  cursorEmptyCaptureFile:
    'This is a Cursor database (state.vscdb), not a chat export. Import does not read it — a large file is skipped so the app does not freeze.',
  cursorEmptyCaptureNext:
    'Next: bring a ZIP, JSON, or JSONL chat export, or shrink the Cursor database and run backup again. Agent transcripts are included when they exist.',
  cursorEmptyCaptureAction: 'Open Import',
  detectedOnMachine: 'Detected on this machine',
  notFound: 'Not found',
  customOverride: 'custom override',
  resetAutoDetect: 'Reset to auto-detect',
  snapshots: 'Snapshots',
  verifyIntegrity: 'Verify integrity',
  snapshotsEmpty: 'No snapshots yet — run a backup from the Dashboard.',
  snapshotsCount: (n) => `${n} snapshot(s)`,
  unlockVaultForSnapshots: 'Unlock the vault to list snapshots.',
  moreSnapshots: (n) => `…and ${n} more`,
  securityAbout: 'Security',
  securityPortability: 'Portable unit = the whole vault folder (not AppData / ~/.config/Pomnia).',
  securityAboutCli: (identity) => identity,
  antivirusTitle: 'Windows / antivirus',
  antivirusLead:
    'Current open-source builds are unsigned — SmartScreen and Symantec/Defender may warn on every new setup.exe. That is normal (new hash = zero reputation), not malware.',
  antivirusWhy:
    'SmartScreen: More info → Run anyway. Symantec: trusting the file once is fine. Only exclude the install folder if AV keeps quarantining the install or vault — a workaround, not the long-term UX.',
  antivirusSigningNote:
    'Goal: Authenticode (OV/EV or Azure Trusted Signing) so the installer just works without warnings. Until then: do not turn off AV, and we do not build the product around exclusion lists.',
  antivirusOpenInstallFolder: 'Open install folder',
  linuxUnsignedTitle: 'Linux / unsigned build',
  linuxUnsignedLead:
    'AppImage and deb are unsigned like the Windows setup — honesty, not a bug. Verify SHA-256 from Releases. No auto-update: you download the new file yourself.',
  previewMode: 'Browser preview — Electron bridge unavailable.',
  cancel: 'Cancel',
  distillEmptyBacklog: 'No new sessions to distill',
  distillEmptyBacklogDetail: 'Backup new chats first, or everything is already distilled.',
  activityBanner: formatActivityBannerEn,
  flowLiveBadge: formatFlowLiveBadgeEn,
  flowFocusBanner: formatFlowFocusBannerEn,
  flowLastMcpBadge: formatFlowLastMcpBadgeEn,
  flowFinaleCaption: 'Index ready — memory available to the agent',
  flowWaitingCaption: 'When something runs, only the active path lights up',
  healthTitle: 'Diagnostics',
  healthLead: 'Quick check — what must work for memory and MCP.',
  healthRefresh: 'Refresh',
  healthVault: 'Vault',
  healthOllama: 'Ollama',
  healthEmbedModel: 'Embedding model',
  healthChatModel: 'Distill model',
  healthBrainCore: 'Local search',
  healthMcp: 'Brain MCP',
  healthVersions: 'Versions',
  healthNotice: 'Notice',
  versionSkewShort: 'different release',
  versionSkewPair: (client, brain) => `Desktop ${client ?? '—'} · Brain ${brain ?? '—'}`,
  versionSkew: (a) => formatVersionSkew(a, 'en') ?? '',
  healthDeployPath: 'Deploy folder (optional)',
  healthOpenLogs: 'Open logs',
  healthOk: 'OK',
  healthFail: 'Issue',
  healthSkip: 'Skipped',
  healthChecking: 'Checking…',
  navDashboard: 'Dashboard',
  navBrowse: 'Chats',
  navImport: 'Import',
  navBrain: 'Brain',
  navSkills: 'Skills',
  navConnect: 'Connect',
  navSettings: 'Settings',
  navGuide: 'How it works',
  navNavigate: 'Navigate',
  browseLeadLoading: 'Loading conversations from your vault…',
  browseLeadEmpty: 'No conversations in this vault yet — import some from the Import tab.',
  browseLeadCount: (n) =>
    `${n} conversations aggregated from every source — searched locally, no GPU.`,
  browseSearchPlaceholder: 'search across all chat content…',
  browseFilterAll: 'All',
  browseNoVaultLead: 'Unlock a vault to browse and search your aggregated chats.',
  browseLoading: 'loading…',
  browseNoMatches: 'No content matches.',
  browseEmptyYet: 'Nothing here yet.',
  browseEmptySource: 'No chats from this source.',
  browseEmptyYetHint: 'Run a backup from the Dashboard or bring exports in via Import.',
  browseEmptySourceHint: 'Pick another source filter above.',
  browseSelectToRead: 'Select a conversation to read it.',
  browseHits: (n) => `${n} hits`,
  browseMsgs: (n) => `${n} msgs`,
  browseMessages: (n) => `${n} messages`,
  sidebarBusyDistill: 'distilling…',
  sidebarBusyImport: 'import…',
  sidebarBusyGeneric: 'working…',
  lockVaultBtn: 'Lock vault',
  vaultLocked: 'locked',
  vaultToastCreated: 'Vault created',
  vaultToastCreateFailed: 'Could not create vault',
  vaultToastUnlocked: 'Vault unlocked',
  vaultToastUnlockFailed: 'Unlock failed',
  vaultToastLocked: 'Vault locked',
  errorBoundaryTitle: 'This page crashed',
  errorBoundaryHint: 'Click another tab in the menu, or reload the app.',
  errorBoundaryReload: 'Reload',
  unexpectedError: 'Unexpected error',
  helpDontKnowStart: 'Not sure where to start →',
  statusStripTitle: 'Where you are now',
  statusDoctorFail: 'Doctor FAIL',
  statusVault: 'Vault',
  statusVaultOpen: 'open',
  statusVaultClosed: 'closed',
  statusBrain: 'Local Brain',
  statusBrainRunning: 'running',
  statusBrainStopped: 'stopped',
  statusOllama: 'Ollama',
  statusOllamaOk: 'OK',
  statusOllamaFail: 'unreachable',
  statusOllamaOptional: 'optional (remote Brain)',
  statusBrainRemote: 'remote',
  statusChecking: 'checking…',
  statusLastDistill: 'Last distill',
  statusNoDistill: 'none yet',
  statusPendingDocs: (n) => `${n} doc(s) waiting for index`,
  statusPendingDocsNone: 'none pending',
  statusDocuments: 'Documents',
  dashboardTitle: 'Command center',
  dashboardLead:
    'Chats from your assistants in one encrypted vault — every MCP-speaking agent can read them.',
  dashboardRescan: 'Rescan',
  dashboardStatSources: 'Sources',
  dashboardStatSourcesSub: 'installed',
  dashboardStatChats: 'Chats',
  dashboardStatChatsSub: 'to capture',
  dashboardStatSnapshots: 'Snapshots',
  dashboardStatSnapshotsClosed: 'no vault',
  dashboardStatSkills: 'Skills',
  dashboardStatSkillsSub: (own, imported) => `${own} own · ${imported} imported`,
  dashboardStatDistilled: 'Notes',
  dashboardStatDistilledSub: 'distilled',
  dashboardStatDocs: 'Documents',
  dashboardStatDocsSub: (size, indexed) => `${size} · ${indexed} indexed`,
  dashboardStatDocsPending: (n) => (n === 1 ? '1 waiting for index' : `${n} waiting for index`),
  dashboardStatDocsClosed: 'no vault',
  skillsPageTitle: 'Skills',
  skillsPageLead:
    'Skills are procedures the agent loads itself via `get_skill`. They are not part of search — ready-made workflows, not knowledge.',
  bookSkillTitle: 'Make a skill from a book',
  bookSkillLead:
    'One book, one skill: the index is always loaded, chapters are read one at a time. Never overwrites an existing skill.',
  bookSkillPick: 'Choose a book',
  bookSkillCategory: 'Category',
  bookSkillCategoryHint:
    'A drawer in the skills list — the folder skills/cli/<category>/. Anything you like: bug-bounty, mikrotik, books. It does not change the skill itself.',
  bookSkillRunning: (phase, done, total) => (total > 0 ? `${phase} ${done}/${total}` : phase),
  bookSkillDone: (slug, chapters) => `Done: ${slug} (${chapters} chapters)`,
  bookSkillFailed: 'Could not build the skill',
  bookSkillNote: 'Distilling runs through your Ollama and takes minutes on a thick book.',
  skillsSectionOwn: 'Own (brain/)',
  skillsSectionImported: 'Imported (cli/)',
  skillsOpenFile: 'Open file',
  skillsOpenFolder: 'Open folder',
  skillsEmptyOwn: 'No own skills in vault/skills/brain/.',
  skillsEmptyImported: 'No imported packages in vault/skills/cli/.',
  skillsBack: '← Dashboard',
  skillsSize: (bytes) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  },
  dashboardSourcesHeading: 'Sources',
  dashboardSelectAll: 'Select all',
  dashboardDeselectAll: 'Deselect all',
  dashboardNoSourcesTitle: 'No AI tools detected on this machine.',
  dashboardNoSourcesDetail:
    'Pomnia looks for Claude Code, Codex, Cursor, Claude Desktop, Antigravity, and VS Code. Install, chat, then Rescan — or Import.',
  dashboardSourcesSelected: (n) => (n === 1 ? '1 source selected' : `${n} sources selected`),
  dashboardReadyVault: (name) => `Ready — backup to “${name}”`,
  dashboardOpenVaultHint: 'Open a vault to enable backup',
  dashboardBackupNotePlaceholder: 'optional note…',
  dashboardBackupAndBrain: 'Backup & to Brain',
  dashboardBackupOnly: 'Backup only',
  dashboardWorking: 'Working…',
  dashboardDistilling: 'Distilling to Brain…',
  dashboardBackupStarting: 'starting…',
  dashboardNoVaultTitle: 'No vault open',
  dashboardNoVaultDetail: 'Create or unlock a vault first.',
  dashboardNothingSelected: 'Nothing selected',
  dashboardBackupDone: (n) => `Backed up ${n} source(s)`,
  dashboardBackupDoneSkipped: (n) => `Backup done — skipped ${n} locked file(s)`,
  dashboardBackupSkippedHint: 'close running apps and backup again',
  dashboardBackupFailed: 'Backup failed',
  dashboardNoDistillSourcesTitle: 'Backup done — nothing to distill',
  dashboardNoDistillSourcesDetail:
    'Distill works for Claude Code, Cursor, and Claude Desktop. Select one of those or use the Brain tab.',
  dashboardBrainOffTitle: 'Backup done — Brain is off',
  dashboardBrainOffDetail: 'Distill needs local search. Start Brain, then continue distill.',
  dashboardBrainStarted: 'Brain started — distilling…',
  dashboardBrainStartFailed: 'Could not start Brain',
  modePickerTitle: 'How do you want to use Pomnia?',
  modePickerLead: 'One installer, two ways to work. You can change this later in Settings.',
  modePickerFullTitle: 'Pomnia (Full / Local)',
  modePickerFullBody: 'Local vault and built-in server on this computer.',
  modePickerMiniTitle: 'Pomnia Mini (Client)',
  modePickerMiniBody: 'Thin client connecting to an existing Pomnia server on your LAN.',
  modePickerContinue: 'Continue',
  modeSwitchTitle: 'App mode',
  modeSwitchLead: 'Mini is a client for a server on your LAN. Full keeps the vault and Brain on this computer.',
  modeSwitchFull: 'Full',
  modeSwitchMini: 'Mini',
  modeSwitchHint: 'Switching mode restarts the app. Saved settings stay.',

  brainStateTitle: 'Brain status',
  brainDoctorRun: 'Check health',
  brainDoctorRunning: 'Checking…',
  brainDoctorTitle: 'Diagnostics (doctor)',
  brainDoctorCopy: 'Copy report',
  brainDoctorCopied: 'Report copied',
  brainDoctorCopyFailed: 'Could not copy report',
  brainDoctorOpenLogs: 'Open logs',
  brainDoctorSummary: (ok, warn, fail) => `${ok} OK · ${warn} WARN · ${fail} FAIL`,
  brainStateLastDistill: (rel) => `Last distill ${rel}`,
  brainStateLoading: 'Loading…',
  brainStateChatsInTools: 'Chats in tools',
  brainStateDistilled: 'Distilled',
  brainStateDistilledHint: 'from current tools scan',
  brainStateVaultNotes: (n) => `vault: ${n} notes`,
  brainStateBacklog: 'Queue',
  brainStatePendingNew: (n) => `+${n} new`,
  brainStateUncountable: 'uncountable (DB > 256 MB)',
  brainPipeCollect: 'Collect',
  brainPipeCollectNote: 'from assistants',
  brainPipeDistill: 'Distill',
  brainPipeDistillNote: 'local model',
  brainPipeIndex: 'Index',
  brainPipeIndexNote: 'embeddings',
  brainPipeDeploy: 'Send',
  brainPipeDeployNote: 'to Brain',
  importDropFailed: 'Drop failed',
  importDropNoPath: 'Pick a file from disk (browser preview has no path).',
  importPick: 'Choose an export file or drop it here',
  importChatDrop: 'Drop export here',
  importChatSealedToast: (added, updated, skipped) => {
    const parts: string[] = []
    if (added) parts.push(`Sealed ${added} new`)
    if (updated) parts.push(`updated ${updated}`)
    if (skipped) parts.push(`skipped ${skipped}`)
    return parts.join(' · ')
  },
  importChatAllDuplicatesDetail: 'Every conversation was already in the vault.',
  importChatNothingRecognized: 'Nothing recognized in that file',
  importChatFailedToast: 'Chat import failed',
  importChatConfirmTitle: 'Confirm seal to vault',
  importChatConfirmSource: (source) => `Source: ${source}`,
  importChatConfirmStats: (conversations, messages) =>
    `${conversations} conversations · ${messages} messages`,
  importChatConfirmTitles: 'Sample titles',
  importChatConfirmGenericWarn:
    'Export format not recognized — content will be saved as a single conversation',
  importChatConfirmSeal: 'Seal to vault',
  importChatConfirmCancel: 'Cancel',
  importChatConfirmDedup: (added, updated, skipped) => {
    const parts: string[] = []
    if (added) parts.push(`${added} new`)
    if (updated) parts.push(`${updated} updated`)
    if (skipped) parts.push(`${skipped} already in vault`)
    return parts.join(' · ')
  },
  importDocPick: 'Choose PDF, DOCX, or EPUB — or drop it here',
  importDocDuplicateToast: 'Document already in the vault — skipped',
  importDocIndexedToast: (chunks) => `Indexed ${chunks} chunk(s)`,
  importDocQueuedToast: 'Saved — index after Brain starts',
  importDocNotIndexedBadge: 'no index',
  importDocOcrHint: 'Little text — likely a scan. Run OCR, then we re-index this document.',
  importDocOcrRun: 'Run OCR',
  importDocOcrBusy: 'OCR running…',
  importDocOcrDoneToast: (pages) => `OCR done (${pages} page(s))`,
  importDocOcrFailedToast: 'OCR failed',
  importDocProgressOcr: 'OCR',
  importDocProgressBrainStart: 'Starting search',
  importDocLibraryTitle: 'Documents in vault',
  importDocLibraryEmpty: 'No imported documents in library.cvb.',
  importDocLibraryStats: (count, size) => `${count} doc(s) · ${size}`,
  importDocLibraryFilter: 'Filter by name…',
  importDocLibraryFilterEmpty: 'No documents match the filter.',
  importDocLibrarySort: 'Sort documents',
  importDocLibrarySortDate: 'Date added',
  importDocLibrarySortName: 'Name',
  importDocLibrarySortSize: 'Size',
  importDocLibraryPending: 'pending index',
  importDocLibraryIndexed: 'indexed',
  importDocDeleteAria: (name) => `Delete “${name}”`,
  importDocDeleteConfirm: (name) =>
    `Delete “${name}”? Only this document’s blobs are removed (not chats/snapshots).`,
  importDocDeletedToast: (name) => `Deleted ${name}`,
  importDocDeleteFailedToast: 'Could not delete document',
  importProviderClaude: 'Settings → Privacy → Export data → conversations.json (ZIP)',
  importProviderChatgpt: 'Settings → Data controls → Export data → conversations.json (ZIP)',
  importProviderGemini:
    'Takeout → My Activity → Gemini Apps only → Multiple formats → JSON (not HTML / not Gems)',
  importProviderGrok: 'Account → export conversations → ZIP/JSON',
  guideTitle: 'Pomnia map',
  guideSubtitle: 'How it works',
  guideLead:
    'Where things live — from raw assistant logs to search via MCP. Local by default; cloud only if you enable LAN deploy or the optional distill API.',
  flowIdleHoverCaption: 'Hover an element to see what it does',
  guideFlowReplay: 'Replay demo',
  guideFlowReplayLast: 'Replay last activity',
  connectPageLeadMini:
    'One instruction the agent carries out itself. You do not need to know where it keeps its config file, or which of three shapes it wants.',
  showMore: 'More',
  showLess: 'Less',
  connectServerMini: 'Server',
  connectAddressLabel: 'Address',
  connectTokenLabel: 'Token',
  connectTokenPlaceholderMini: 'Paste a token',
  connectStatusConnected: 'Connected',
  connectStatusOffline: 'No connection',
  connectStatusOther: 'Another server',
  connectRefresh: 'Refresh',
  connectCountNotes: (n: number) => (n === 1 ? '1 note' : `${n} notes`),
  connectCountSessions: (n: number) => (n === 1 ? '1 session' : `${n} sessions`),
  connectCountDocs: (n: number) => (n === 1 ? '1 document' : `${n} documents`),
  connectLocalReady: 'ready locally',
  connectReachable: 'reachable',
  connectUnreachable: 'no answer',
  connectTokenRejectedShort: 'The server refused this token.',
  connectAdminNeededShort: 'Skills and prompts need an administrator token.',
  agentBrainModeMini: 'Memory for the agent',
  agentBrainModeHintMini: 'Reads memory at the start and saves what matters.',
  seenClientsUnsupportedShort: 'This server does not list connections.',
  connectPageLead:
    'Copy the MCP config and paste it in your client (Cursor, Claude, Antigravity…) — Pomnia rewrites the `pomnia` block to this app’s Brain and leaves other servers alone.',
  connectStepReload: 'Reload the MCP client (e.g. Reload Window)',
  connectMacNoAppHint:
    'Without Desktop: docs/CURSOR-MCP.md — same MCP JSON (Cursor example; other clients via Connect).',
  agentBrainMode: 'Agent Brain Mode',
  agentBrainModeHint:
    'Adds a rule so the agent reads your memory at the start and records milestones by itself, instead of waiting to be told.',
  agentBrainModeHintMore:
    'The rule goes where each client looks for one (Cursor rules, CLAUDE.md, GEMINI.md). "Connected" only means the MCP file exists — not that the agent has used the memory yet.',
  agentBrainModeBriefTitle: 'Agent rule (Brain Mode / Pomnia)',
  agentBrainModeBriefCopy: 'Copy rule to file path',
  agentBrainModeBriefWrite: 'Save rule to disk',
  agentBrainModeBriefWritten: 'Pomnia rule saved',
  agentBrainModeBriefWriteFailed: 'Could not save rule',
  agentBrainModeRuleCopy: 'Copy rule (AGENTS.md / rules)',
  agentBrainModeNoPath:
    'This client has no fixed rules path — paste the block into AGENTS.md or the system prompt.',
  agentBrainModeRefreshHint:
    'After changing the Handshake phrase: save the rule again. Cursor: also copy pomnia.mdc into the project `.cursor/rules/` (Agent loads workspace rules), then Reload Window + NEW chat. Claude / Antigravity: full restart + new chat. Active chats do not reload CLAUDE.md / pomnia.mdc / GEMINI.md.',

  // ── Connect: first-run checklist ──────────────────────────────────────────
  connectChecklistTitle: 'First connection (4 steps)',
  connectStepUrl: 'Brain MCP URL (brain-core :7865)',
  connectStepToken: 'Bearer token (required for remote)',
  connectStepCopy: 'Copy mcp.json (one pomnia → /mcp)',
  connectCopyForClient: (name) => `Copy mcp.json for ${name}`,
  connectTokenPlaceholder: 'Bearer token (required for remote)',
  connectTokenRequiredMini: 'MCP will not work without a token.',
  connectTokenRequired: 'Remote MCP usually will not work without a token — paste or create one below.',
  connectOpenDashboard: 'Open the token dashboard',
  connectPlainHttpWarn:
    'This Brain URL is plain HTTP off localhost — passwords and bearer tokens travel in cleartext. Prefer HTTPS (proxy) or WireGuard.',
  connectPartialTitle: 'Incomplete mcp.json — vault/library missing',
  connectPartialDetail:
    'One `pomnia` server → /mcp is the whole configuration. Copy a fresh snippet below.',
  connectPartialFix: 'Copy the full config below and overwrite or merge mcp.json',
  embeddedBrainNotRunning: 'The local search engine is not running. Open the tab',
  embeddedBrainNotRunningLink: 'Brain',

  // ── Import ────────────────────────────────────────────────────────────────
  importTitle: 'Import',
  importLead: 'Upload an export from Claude.ai, ChatGPT, Gemini or Grok — it lands in the vault.',
  importPickBusy: 'Importing…',
  importVaultClosed: 'Unlock the vault first',
  importFormats: 'ZIP · JSON · JSONL · MD — the source is detected automatically',
  importSelect: 'Choose a file…',
  importChatSection: 'Chat exports',
  importDocSection: 'Documents',
  importDocBusy: 'Importing the document…',
  importDocFormats: 'PDF · DOCX · EPUB · MD · TXT — encrypted in the vault, indexed for search',
  importDocSelect: 'Choose a document…',
  importDocDrop: 'Drop the file here',
  importUnsupportedFormat: 'Unsupported format',
  importDocDone: 'Document imported',
  importDocBrainOff: 'Start the local search engine (Brain) to index the chunks.',
  importDocQueuedHint: 'Saved to the vault — it will be indexed once Brain starts.',
  importDocFailedToast: 'Document import failed',
  importDocIndexedBadge: (chunks) => `${chunks} chunks`,
  importDocPagesBadge: (n) => `${n} pp.`,
  importDocEncryptedBadge: 'encrypted in the vault',
  importDocProgressParse: 'Parsing',
  importDocProgressIndex: 'Indexing',
  importDocProgressEncrypt: 'Encrypting into the vault',
  importProviders: 'Where to get an export',
  importLegalNote:
    'Pomnia imports official exports only — it never signs in to your accounts. Claude Desktop and Gemini need an export from the web version.',

  // ── Guide ─────────────────────────────────────────────────────────────────
  guideStep1Title: 'Step 1 — Collect',
  guideStep1Body:
    'Cursor, Claude Code, Antigravity… — Pomnia reads the live logs off your disk, or imports ZIP/JSON exports.',
  guideStep1Where: 'Dashboard → Backup · Import',
  guideStep2Title: 'Step 2 — The Pomnia vault',
  guideStep2Body:
    'The vault folder you picked when creating it (e.g. C:\\Vault or ~/Vault — any name, sometimes *.pomnia). Encrypted snapshots plus documents. An archive, not a search engine, and not the app data directory.',
  guideStep2Where: 'Dashboard · Settings → Vault',
  guideStep3Title: 'Step 3 — Distill',
  guideStep3Body:
    'Ollama (qwen) shortens conversations into notes in brain-notes/ — summaries, NOT full copies of the chats.',
  guideStep3Where: 'Brain → Prepare memory',
  guideStep4Title: 'Step 4 — Search engine',
  guideStep4Body:
    'The embedded brain builds library.db — chunks plus embeddings, locally on this machine.',
  guideStep4Where: 'Brain → Local search engine',
  guideStep5Title: 'Step 5 — Agent over MCP',
  guideStep5Body:
    'An MCP client connects the agent to the local search engine. While coding, the agent can call search_library (RAG) and optionally load skills — that is asking a question mid-work, not writing to memory.',
  guideStep5Where: 'Connect · search_library · get_skill',
  guideStepOptionalTitle: 'Optional — a Brain server',
  guideStepOptionalBody:
    'Deploy a copy of the notes to an optional Brain server on your LAN — shared memory for several machines.',
  guideStepOptionalWhere: 'Brain → Advanced → Deploy',
  guideDocsTitle: 'Documents (PDF / EPUB)',
  guideDocsBody:
    'Import → vault (encrypted) → straight to the embedding index. NO LLM distillation — chunk and embed only.',
  guideDocsWhere: 'Import → Documents',
  guideOpenTab: 'Open the tab',
  guideFlowReplayLastNone: 'Nothing recorded yet — run a distillation, an import or an MCP query.',
  guideFlowReplayLastBusy: 'Hold on — something is running right now.',
  guideFlowReplayHint:
    'A demo of the steps, or a replay of the last real run (distillation, import, MCP)',
  guideFlowMainLegend: 'Chat path',
  guideFlowDocsLegend: 'Document path',
  guideFlowOptionalLegend: 'Optional',
  guideFlowAgentLegend: 'Agent query',
  guideFlowMiniExpand: 'Full map →',
  flowEdgeMemoryReturn: 'answer from memory',

  // ── Flow diagram nodes ────────────────────────────────────────────────────
  flowNodeAiLabel: 'AI tools',
  flowNodeAiHint: 'Cursor, Claude Code, Antigravity — raw session logs on your local disk.',
  flowNodeAiDisk: 'Cursor · Claude · Antigravity',
  flowNodeVaultLabel: 'Vault folder',
  flowNodeVaultLabelPip: 'Vault',
  flowNodeVaultHint:
    'The encrypted archive (header.json, blobs, skills/, USER.md, distilled…) — the whole folder, e.g. C:\\Vault or ~/Vault.',
  flowNodeVaultDisk: 'e.g. C:\\Vault · ~/Vault',
  flowNodeDistillLabel: 'Distill',
  flowNodeDistillHint:
    'Ollama (qwen) shortens conversations into terse notes — not full copies of the chats.',
  flowNodeDistillDisk: 'localhost:11434',
  flowNodeNotesLabel: 'brain-notes',
  flowNodeNotesHint: 'Distilled session summaries, ready to index.',
  flowNodeNotesDisk: 'notes/distilled',
  flowNodeLibraryLabel: 'library.db',
  flowNodeLibraryLabelPip: 'library.db',
  flowNodeLibraryHint: 'Embedded brain: text chunks plus embedding vectors, locally on this PC.',
  flowNodeLibraryDisk: 'core-data/library.db',
  flowNodeMcpLabel: 'Agent over MCP',
  flowNodeMcpLabelPip: 'MCP agent',
  flowNodeMcpHint: 'The agent connects over MCP — the bridge to the local Brain search engine.',
  flowNodeMcpDisk: 'Connect · mcp.json',
  flowAgentLayerSkills: 'skills',
  flowAgentLayerSearch: 'search_library',
  flowMiniStatus: (state) => (state.kind === 'idle' ? 'Idle' : formatFlowFocusBannerEn(state)),
  dashboardActivityNow: (state) => formatFlowLiveBadgeEn(state),
  dashboardActivityLast: (relative) => `Last activity: distillation ${relative}`,
  dashboardActivityNone: 'No distillation yet — start Brain to prepare your memory',
  flowNodeImportLabel: 'Import',
  flowNodeImportHint: 'PDF, EPUB, ZIP — lands in the vault without LLM distillation.',
  flowNodeImportDisk: 'vault/library.cvb',
  flowNodeDocsIndexLabel: 'Index',
  flowNodeDocsIndexHint: 'Chunk and embed — no distillation.',
  flowNodeDocsIndexDisk: 'library.db (docs)',
  flowNodeDeployLabel: 'Deploy',
  flowNodeDeployHint: 'An optional copy of the notes on a remote Brain server.',
  flowNodeDeployDisk: 'Brain server (opt.)',
}

let cachedEn: UiLabels | null = null

/** @param _simple ignored — kept for call-site compatibility; language does not depend on simple mode */
export function uiLabels(_simple?: boolean): UiLabels {
  if (getUiLocale() === 'en') {
    if (!cachedEn) cachedEn = { ...PL_LABELS, ...EN_LABELS }
    return cachedEn
  }
  return PL_LABELS
}

/** Invalidate EN merge cache after locale switch (store calls this). */
export function invalidateUiLabelsCache(): void {
  cachedEn = null
}

