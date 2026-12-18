// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { headerMarkClass, primaryButtonClass } from './calmChrome.js'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const ui = readFileSync(new URL('../components/ui.tsx', import.meta.url), 'utf8')
const connect = readFileSync(new URL('../pages/Connect.tsx', import.meta.url), 'utf8')

function source(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), 'utf8')
}

describe('Mini chrome drops decorative glow', () => {
  it('keeps header size and drops ring-glow on Mini only', () => {
    expect(headerMarkClass(false)).toBe(
      'flex h-11 w-11 items-center justify-center rounded-2xl accent-grad ring-glow',
    )
    expect(headerMarkClass(true)).toBe(
      'flex h-14 w-14 items-center justify-center rounded-2xl accent-grad',
    )
    expect(headerMarkClass(true)).not.toContain('ring-glow')
    expect(headerMarkClass(true, true)).toBe(
      'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl accent-grad',
    )
    expect(headerMarkClass(false, true)).toContain('ring-glow')
    expect(headerMarkClass(false, true)).toContain('h-11 w-11')
  })

  it('keeps the primary fill and drops the coloured shadow on Mini only', () => {
    expect(primaryButtonClass(false)).toBe(
      'accent-grad text-white shadow-[0_10px_30px_-10px_#34d399cc]',
    )
    expect(primaryButtonClass(true)).toBe('accent-grad text-white')
    expect(primaryButtonClass(true)).not.toMatch(/shadow-\[/)
    // Same control, same type colour. Only the halo differs.
    expect(primaryButtonClass(true).startsWith('accent-grad text-white')).toBe(true)
    expect(primaryButtonClass(false).startsWith('accent-grad text-white')).toBe(true)
  })

  it('wires Mini headers and the shared primary button through those classes', () => {
    expect(connect).toContain('headerMarkClass(isMini)')
    expect(connect).not.toContain('ring-glow')
    expect(source('../pages/MiniSkills.tsx')).toContain('headerMarkClass(true, true)')
    expect(source('../pages/MiniSkills.tsx')).not.toContain('ring-glow')
    expect(source('../pages/MiniPrompts.tsx')).toContain('headerMarkClass(true, true)')
    expect(source('../pages/MiniPrompts.tsx')).not.toContain('ring-glow')
    expect(source('../pages/MiniIngest.tsx')).toContain('headerMarkClass(true)')
    expect(source('../pages/MiniIngest.tsx')).not.toContain('ring-glow')
    expect(ui).toContain('primaryButtonClass(isMini)')
    expect(ui).not.toContain('shadow-[0_10px_30px_-10px_#34d399cc]')
  })

  it('leaves desktop header glow where Mini does not render those pages', () => {
    for (const file of ['../pages/Prompts.tsx', '../pages/Brain.tsx', '../pages/Dashboard.tsx', '../pages/Import.tsx', '../pages/Onboarding.tsx']) {
      expect(source(file)).toContain('ring-glow')
    }
  })

  it('clears ring-glow inside Mini without touching the keyboard focus ring or desktop themes', () => {
    expect(css).toMatch(/html\[data-theme\] \[data-flavour='mini'\] \.ring-glow/)
    expect(css).toMatch(/\[data-flavour='mini'\] \.ring-glow\s*\{[^}]*box-shadow:\s*none/)
    expect(css).toMatch(/\.ring-glow \{\s*box-shadow: 0 0 0 1px #ffffff1f, 0 0 40px -8px #34d39999;\s*\}/)
    expect(css).toMatch(/html\[data-theme='iris'\] \.ring-glow \{/)
    expect(css).toMatch(/html\[data-theme='glass'\] \.ring-glow \{/)
    expect(css).toMatch(
      /:focus-visible \{\s*outline: 2px solid color-mix\(in srgb, var\(--color-mint\) 75%, transparent\);/,
    )
    // The Button does not cancel that outline. Fields do, on purpose, and
    // replace it with their own focus ring — that is not this change.
    const buttonStart = ui.indexOf('export function Button')
    const buttonEnd = ui.indexOf('export function Badge')
    const button = ui.slice(buttonStart, buttonEnd)
    expect(button).not.toContain('outline-none')
    expect(button).toContain('primaryButtonClass(isMini)')
  })
})
