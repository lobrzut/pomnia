// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Which Pomnia this build is.
 *
 * `full` is the app as it has always been: it reads the assistants' own stores,
 * distils on a local GPU, imports documents, and can run a brain inside itself.
 *
 * `mini` is the other half of a self-hosted pair. It wires MCP into the agents.
 * It has no brain, no Ollama, no distiller, and no vault of its own. It does
 * have an importer: `import` is one of MINI_ROUTES, and that screen parses
 * here and sends to the server rather than into a local vault. The memory
 * lives on the server the agents query, so a second encrypted store here
 * would be a second thing to disagree with it, and the only guard against two
 * Pomnias opening one vault is Electron's single-instance lock -- which is
 * keyed on userData and does not see two builds with different identities.
 *
 * Connect, the whole reason Mini exists, touches `vault` once: in a comment.
 *
 * The split is not a guess about what people need. Measured on a live vault:
 * before MCP existed, 1626 notes were distilled because there was no other way
 * to get anything in. After it, the client whose MCP actually worked saved
 * directly 69% of the time, while the one whose search was broken saved 7% and
 * had 492 conversations distilled to make up for it. Distillation was standing
 * in for wiring that did not work. Wiring is what Mini is for.
 *
 * A flavour, not a fork: two copies of Connect would drift, and Connect is the
 * one screen this product cannot afford to have two versions of.
 */

export type Flavour = 'full' | 'mini'

/**
 * Compile-time default. Unified builds are `full`; a legacy `--mode mini`
 * pack still boots as Mini until settings say otherwise.
 */
export const COMPILE_FLAVOUR: Flavour =
  (import.meta.env?.VITE_POMNIA_FLAVOUR as Flavour | undefined) === 'mini' ? 'mini' : 'full'

/**
 * Live bindings. Screens read `isMini` / `FLAVOUR` at render time, so a mode
 * switch after settings load (or from the first-launch picker) updates chrome
 * without a second copy of Connect.
 */
export let FLAVOUR: Flavour = COMPILE_FLAVOUR

export let isMini = FLAVOUR === 'mini'

export function applyRuntimeFlavour(mode: Flavour): void {
  FLAVOUR = mode
  isMini = mode === 'mini'
}

/**
 * Routes Mini ships.
 *
 * `connect` is the reason it exists, and being first makes it the fallback for
 * a route inherited from a full install. `settings` carries the server address
 * and the token. `skills` and `prompts` are the two libraries that live on that
 * server — Mini reaches them over the admin API rather than holding a copy.
 * `import` is how material reaches a memory Mini does not hold — it parses here
 * and sends to the server, the only sink it has — and it sits last because it
 * is the occasional errand, not the daily screen.
 *
 * The sidebar follows this order, rather than the full app's, so the reason
 * Mini exists is at the top of it.
 */
export const MINI_ROUTES = ['connect', 'settings', 'skills', 'prompts', 'import'] as const

/** Every screen the full app registers. Mini is the subset in MINI_ROUTES. */
export const FULL_ROUTES = [
  'dashboard',
  'browse',
  'import',
  'brain',
  'connect',
  'settings',
  'guide',
  'skills',
  'prompts',
] as const

export type AppRoute = (typeof FULL_ROUTES)[number]

/** Screens this build may render. Order is the Mini sidebar order. */
export function allowedRoutes(flavour: Flavour): readonly AppRoute[] {
  return flavour === 'mini' ? MINI_ROUTES : FULL_ROUTES
}

/**
 * Where a stored route lands. The store boots on `dashboard`. Mini does not
 * ship that page, so a route it cannot show falls through to Connect — the
 * same fallback the shell used when the page registry missed.
 */
export function resolveShellRoute(flavour: Flavour, route: string): AppRoute {
  const allowed = allowedRoutes(flavour)
  if ((allowed as readonly string[]).includes(route)) return route as AppRoute
  return MINI_ROUTES[0]
}

export function initialRoute(flavour: Flavour): AppRoute {
  return resolveShellRoute(flavour, 'dashboard')
}
