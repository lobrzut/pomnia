import { afterEach, describe, expect, it } from 'vitest'

import { readFileSync } from 'node:fs'

import {
  FLAVOUR,
  FULL_ROUTES,
  allowedRoutes,
  initialRoute,
  isMini,
  MINI_ROUTES,
  resolveShellRoute,
  applyRuntimeFlavour,
} from './flavour.js'

/**
 * Mini exists because measurement said wiring, not distillation, is where the
 * value is: the client whose MCP worked saved directly 69% of the time; the one
 * whose search was broken saved 7% and had 492 conversations distilled to cover
 * for it.
 */
describe('build flavour', () => {
  afterEach(() => {
    applyRuntimeFlavour('full')
  })

  it('defaults to the full app', () => {
    // No env var, no surprises: an ordinary build is the app it has always been.
    expect(FLAVOUR).toBe('full')
    expect(isMini).toBe(false)
  })

  it('lets runtime appMode override the compile-time default', async () => {
    const { applyRuntimeFlavour } = await import('./flavour.js')
    applyRuntimeFlavour('mini')
    const again = await import('./flavour.js')
    expect(again.FLAVOUR).toBe('mini')
    expect(again.isMini).toBe(true)
    applyRuntimeFlavour('full')
    expect(again.FLAVOUR).toBe('full')
    expect(again.isMini).toBe(false)
  })

  it('ships exactly the five screens Mini is for', () => {
    // Connect is the reason it exists; Settings carries the server and the
    // token; Skills and Prompts are the two libraries on that server, which
    // Mini can reach without holding a vault; Import is how material gets in.
    expect([...MINI_ROUTES]).toEqual(['connect', 'settings', 'skills', 'prompts', 'import'])
  })

  it('puts the reason it exists first and the errand last', () => {
    // The sidebar renders in this order, so Connect leads and Import — the
    // occasional job, not the daily screen — sits at the bottom.
    expect(MINI_ROUTES[0]).toBe('connect')
    expect(MINI_ROUTES[MINI_ROUTES.length - 1]).toBe('import')
  })

  it('lands on Connect, not on a page it does not have', () => {
    // A route inherited from a full install must resolve to something Mini
    // actually ships, and the first entry is what App falls back to.
    expect(MINI_ROUTES[0]).toBe('connect')
  })

  it('names a different screen set, and a different first screen, per flavour', () => {
    // The store boots on dashboard. Full has that page. Mini does not, so the
    // shell opens Connect — the first route Mini actually ships.
    const store = readFileSync(new URL('../store/useStore.ts', import.meta.url), 'utf8')
    expect(store).toMatch(/route:\s*'dashboard'/)
    expect(initialRoute('full')).toBe('dashboard')
    expect(initialRoute('mini')).toBe('connect')
    expect([...allowedRoutes('full')]).toEqual([...FULL_ROUTES])
    expect([...allowedRoutes('mini')]).toEqual(['connect', 'settings', 'skills', 'prompts', 'import'])
    expect(resolveShellRoute('mini', 'dashboard')).toBe('connect')
    expect(resolveShellRoute('mini', 'brain')).toBe('connect')
    expect(resolveShellRoute('mini', 'skills')).toBe('skills')
    expect(resolveShellRoute('full', 'brain')).toBe('brain')
    expect(resolveShellRoute('full', 'not-a-route')).toBe('connect')
  })

  it('does not still claim Mini has no importer', () => {
    const src = readFileSync(new URL('./flavour.ts', import.meta.url), 'utf8')
    expect(src).not.toMatch(/no importer/)
    expect(src).toContain('`import` is one of MINI_ROUTES')
  })

  it('the shell asks this module which screen to open', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('allowedRoutes(FLAVOUR)')
    expect(app).toContain('resolveShellRoute(FLAVOUR, route)')
    expect(app).toContain('applyRuntimeFlavour')
  })
})
