// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { useEffect, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import Aurora from './components/Aurora'
import { Sidebar, TitleBar } from './components/Shell'
import { Toasts } from './components/ui'
import { DistillPreflightDialog } from './components/DistillPreflightDialog'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useStore, type Route } from './store/useStore'
import { api } from './lib/api'
import { applyColorScheme, isColorScheme } from './lib/theme'
import { invalidateUiLabelsCache, uiLabels } from './lib/labels'
import { isUiLocale, setUiLocaleCache } from './lib/uiLocale'
import Dashboard from './pages/Dashboard'
import Browse from './pages/Browse'
import ImportPage from './pages/Import'
import Brain from './pages/Brain'
import Connect from './pages/Connect'
import Settings from './pages/Settings'
import Skills from './pages/Skills'
import VaultGate from './pages/VaultGate'
import Onboarding from './pages/Onboarding'
import HowItWorks from './pages/HowItWorks'
import FloatingMonitor from './pages/FloatingMonitor'
import ProfilePreview from './pages/ProfilePreview'
import { FLAVOUR, allowedRoutes, applyRuntimeFlavour, COMPILE_FLAVOUR, isMini, MINI_ROUTES, resolveShellRoute } from './lib/flavour'
import MiniIngest from './pages/MiniIngest'
import MiniSkills from './pages/MiniSkills'
import MiniPrompts from './pages/MiniPrompts'
import Prompts from './pages/Prompts'
import ModePicker from './pages/ModePicker'

function pagesForCurrentMode() {
  const allPages = {
    dashboard: Dashboard,
    browse: Browse,
    // Mini gets its own: the full Import talks about a vault, a local index and
    // a distiller running here, and none of those exist in Mini.
    import: isMini ? MiniIngest : ImportPage,
    brain: Brain,
    connect: Connect,
    settings: Settings,
    guide: HowItWorks,
    // Mini gets its own: the full Skills page reads the vault, and Mini reaches
    // the same files on the server instead.
    skills: isMini ? MiniSkills : Skills,
    // Same split as skills: the full app lists the prompts in the vault it
    // holds, Mini reaches the same files on the server.
    prompts: isMini ? MiniPrompts : Prompts,
  } as const

  /**
   * Mini ships MINI_ROUTES. Anything else is reachable only through a stale
   * route left in storage, so it is removed from the registry rather than just
   * hidden from the sidebar — a page that cannot be navigated to but still
   * renders is a page that will be found by accident.
   */
  return Object.fromEntries(allowedRoutes(FLAVOUR).map((r) => [r, allPages[r]])) as Partial<
    Record<Route, (typeof allPages)[keyof typeof allPages]>
  >
}

function isFloatingMonitorRoute(): boolean {
  const hash = window.location.hash.replace(/^#/, '')
  return hash === '/floating-monitor' || hash === 'floating-monitor'
}

function isProfilePreviewRoute(): boolean {
  const hash = window.location.hash.replace(/^#/, '')
  return hash === '/profile-preview' || hash === 'profile-preview'
}

/** Load persisted theme + locale; live-sync across main / PiP windows. */
function useThemeSync() {
  const loadAppSettings = useStore((s) => s.loadAppSettings)
  useEffect(() => {
    void loadAppSettings()
    const offScheme = api.onColorScheme((scheme) => {
      const next = isColorScheme(scheme) ? scheme : 'mint'
      applyColorScheme(next)
      useStore.setState({ colorScheme: next })
    })
    const offLocale = api.onUiLocale((locale) => {
      const next = isUiLocale(locale) ? locale : 'pl'
      setUiLocaleCache(next)
      invalidateUiLabelsCache()
      useStore.setState({ uiLocale: next })
    })
    return () => {
      offScheme()
      offLocale()
    }
  }, [loadAppSettings])
}

function FloatingShell({ children, dense }: { children: ReactNode; dense?: boolean }) {
  useThemeSync()
  return (
    <div
      className={clsx(
        'floating-pip-root flex h-screen w-screen flex-col overflow-hidden bg-transparent',
        dense ? 'px-1.5 py-1' : 'p-2',
      )}
    >
      {children}
      <Toasts />
    </div>
  )
}

export default function App() {
  if (isFloatingMonitorRoute()) {
    return (
      <FloatingShell dense>
        <FloatingMonitor />
      </FloatingShell>
    )
  }

  if (isProfilePreviewRoute()) {
    return (
      <FloatingShell>
        <ProfilePreview />
      </FloatingShell>
    )
  }

  const { route, setRoute, scan, refreshVault, vault, toast, onboarded, loadAppSettings, initGlobalActivity, uiLocale } = useStore()
  const [modeReady, setModeReady] = useState(false)
  const [needsPicker, setNeedsPicker] = useState(false)
  const [, setModeTick] = useState(0)

  useEffect(() => {
    void api
      .appModeState()
      .then((state) => {
        if (state.needsPicker || !state.mode) {
          setNeedsPicker(true)
        } else {
          applyRuntimeFlavour(state.mode)
        }
        setModeReady(true)
        setModeTick((n) => n + 1)
      })
      .catch(() => {
        applyRuntimeFlavour(COMPILE_FLAVOUR)
        setModeReady(true)
      })
  }, [])

  useEffect(() => {
    void scan()
    void refreshVault()
    void loadAppSettings().then(() => {
      const s = useStore.getState()
      void api.appSettingsSet({
        ollamaUrl: s.ollamaUrl || undefined,
        brainMcpUrl: s.remoteBrainUrl || undefined,
        brainDeployUrl: s.brainDeployUrl || undefined,
        brainTarget: s.brainTarget,
        connectToken: s.connectToken || undefined,
        ...(s.onboarded ? { onboarded: true } : {}),
      }).catch(() => {})
    })
    const offScheme = api.onColorScheme((scheme) => {
      const next = isColorScheme(scheme) ? scheme : 'mint'
      applyColorScheme(next)
      useStore.setState({ colorScheme: next })
    })
    const offLocale = api.onUiLocale((locale) => {
      const next = isUiLocale(locale) ? locale : 'pl'
      setUiLocaleCache(next)
      invalidateUiLabelsCache()
      useStore.setState({ uiLocale: next })
    })
    const offActivity = initGlobalActivity()
    const offNavigate = api.onAppNavigate((r) => {
      if (r === 'guide' || r === 'dashboard' || r === 'browse' || r === 'import' || r === 'brain' || r === 'connect' || r === 'settings') {
        setRoute(r)
      }
    })
    const offAppToast = api.onAppToast((t) => {
      toast(t)
    })
    // Surface otherwise-silent async failures as toasts (diagnostics).
    const onErr = (e: ErrorEvent) => toast({ kind: 'error', title: uiLabels().unexpectedError, detail: e.message })
    const onRej = (e: PromiseRejectionEvent) =>
      toast({ kind: 'error', title: uiLabels().unexpectedError, detail: String((e.reason as Error)?.message ?? e.reason) })
    window.addEventListener('error', onErr)
    window.addEventListener('unhandledrejection', onRej)
    return () => {
      window.removeEventListener('error', onErr)
      window.removeEventListener('unhandledrejection', onRej)
      offScheme()
      offLocale()
      offActivity()
      offNavigate()
      offAppToast()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!modeReady) {
    return <div className="h-full bg-[#060a08]" data-testid="mode-boot" />
  }

  if (needsPicker) {
    return (
      <ModePicker
        onChoose={async (mode) => {
          await api.appSetMode(mode, false)
          applyRuntimeFlavour(mode)
          setNeedsPicker(false)
          setModeTick((n) => n + 1)
          if (mode === 'mini') setRoute('connect')
        }}
      />
    )
  }

  // A build that drops pages can inherit a route pointing at one of them.
  const pages = pagesForCurrentMode()
  const shellRoute = resolveShellRoute(FLAVOUR, route)
  const Page = pages[shellRoute] ?? pages[MINI_ROUTES[0]]!

  return (
    <div
      className="grain relative flex h-full flex-col overflow-hidden"
      data-flavour={isMini ? 'mini' : 'full'}
      key={uiLocale}
    >
      <Aurora />
      <TitleBar />
      <div className="relative z-10 flex min-h-0 flex-1">
        <Sidebar />
        {/* `min-w-0` is load-bearing. A flex item defaults to `min-width: auto`,
            which means it refuses to shrink below its own content — so on a
            narrow window main kept its natural width, pushed past the viewport,
            and the whole app grew a horizontal scrollbar with the buttons on
            the right edge cut off. Every page inherited the fault; it looked
            like several pages were broken.

            The padding scales with the window for the same reason: 72px of
            side padding is comfortable at 1200px and a quarter of the usable
            width at 630px, which is what a 150% display scale leaves.

            That padding has to live on the absolute layer, not on main. An
            absolute `inset-0` child is positioned against main's padding edge,
            so padding on main is covered and the page sits flush with the
            window edge — which is how Odśwież and the row actions got clipped. */}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Absolute stack keeps main height stable while pages crossfade — avoids flex collapse / scroll thrash. */}
          <AnimatePresence initial={false}>
            <motion.div
              key={route}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4, pointerEvents: 'none' }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className={
                isMini
                  ? 'absolute inset-0 flex min-h-0 min-w-0 flex-col overflow-y-auto px-5 pb-6 pt-5'
                  : 'absolute inset-0 flex min-h-0 min-w-0 flex-col overflow-y-auto px-4 pb-3 pt-3 sm:px-6 lg:px-9'
              }
            >
              <ErrorBoundary>
                <Page />
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {/* First run: full setup wizard. After that: plain lock gate when the vault is closed. */}
      {/* No exit animation on full-screen gates — AnimatePresence left a z-40 overlay at opacity 0 that still captured clicks. */}
      {/*
        Mini has neither onboarding nor a vault.

        The wizard walks through sources, Ollama and a VRAM profile, all of
        which belong to the half Mini does not ship. The vault is the sharper
        point: the memory lives on the server the agents query, so a second
        encrypted store on this machine would be a second thing to disagree
        with it — and the only guard against two Pomnias opening one vault is
        Electron's single-instance lock, which is keyed on userData and
        therefore does not see two builds with different identities.

        Connect needs none of it: the whole page touches `vault` once, in a
        comment. So Mini opens straight onto the one thing it does.
      */}
      {isMini ? null : !onboarded ? <Onboarding /> : !vault.open ? <VaultGate /> : null}
      <DistillPreflightDialog />
      <Toasts />
    </div>
  )
}
