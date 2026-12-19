// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
// @vitest-environment happy-dom
/**
 * S4 — a deleted skill and a saved prompt signature leave the shared pointer.
 * S6 — the row text is a button, reached from the keyboard, and each checkbox
 * names its own row.
 */
import { act, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { categoryIsPicked } from '@core/brain/agentReference'
import type { LocalSkillEntry } from '../lib/types'
import { setUiLocaleCache } from '../lib/uiLocale'
import { AgentPickBar, ListRow } from '../components/EntityList'
import { useStore } from '../store/useStore'
import Prompts from './Prompts'
import Skills from './Skills'

const harness = vi.hoisted(() => {
  type Arg = { name: string; required: boolean }
  const state: {
    own: LocalSkillEntry[]
    imported: LocalSkillEntry[]
    promptArgs: Arg[]
  } = { own: [], imported: [], promptArgs: [] }
  const api = {
    skillsList: vi.fn(async () => ({
      skillsRoot: '/vault/skills',
      own: state.own.map((s) => ({ ...s })),
      imported: state.imported.map((s) => ({ ...s })),
    })),
    skillsDelete: vi.fn(async (path: string) => {
      state.own = state.own.filter((s) => s.path !== path)
      state.imported = state.imported.filter((s) => s.path !== path)
      return { ok: true }
    }),
    skillsRead: vi.fn(async (path: string) => ({ ok: true as const, text: '# skill\n', path })),
    skillsWrite: vi.fn(async () => ({ ok: true as const })),
    skillsReveal: vi.fn(async () => {}),
    promptsList: vi.fn(async () => ({
      promptsRoot: '/vault/prompts',
      prompts: [
        {
          name: 'brief',
          description: 'A brief',
          arguments: state.promptArgs.map((a) => ({ ...a })),
          path: '/vault/prompts/brief.md',
          folderPath: '/vault/prompts',
          sizeBytes: 40,
          mtimeMs: 1,
        },
      ],
    })),
    promptsRead: vi.fn(async () => ({
      ok: true as const,
      text: '---\ndescription: Brief\narguments:\n  - name: zadanie\n    required: true\n---\n{{zadanie}}\n',
      path: '/vault/prompts/brief.md',
    })),
    promptsWrite: vi.fn(async (_name: string, text: string) => {
      if (text.includes('name: temat')) {
        state.promptArgs = [
          { name: 'temat', required: true },
          { name: 'ton', required: false },
        ]
      }
      return { ok: true as const }
    }),
    promptsDelete: vi.fn(async () => ({ ok: true as const })),
    promptsCreate: vi.fn(async (name: string) => ({ ok: true as const, path: `/vault/prompts/${name}.md` })),
  }
  return { state, api }
})

vi.mock('../lib/api', () => ({ api: harness.api }))

function skill(entry: Pick<LocalSkillEntry, 'kind' | 'name' | 'path'> & { category?: string }): LocalSkillEntry {
  return {
    description: entry.name,
    folderPath: entry.path.replace(/\/[^/]+$/, ''),
    sizeBytes: 12,
    mtimeMs: 1,
    ...entry,
  }
}

const OWN = skill({ kind: 'own', name: 'own-skill', path: '/vault/skills/brain/own-skill.md' })
const ALPHA_ONE = skill({
  kind: 'imported',
  name: 'alpha-one',
  category: 'alpha',
  path: '/vault/skills/cli/alpha/alpha-one/SKILL.md',
})
const ALPHA_TWO = skill({
  kind: 'imported',
  name: 'alpha-two',
  category: 'alpha',
  path: '/vault/skills/cli/alpha/alpha-two/SKILL.md',
})
const BETA_ONE = skill({
  kind: 'imported',
  name: 'beta-one',
  category: 'beta',
  path: '/vault/skills/cli/beta/beta-one/SKILL.md',
})

const copied: string[] = []

// React otherwise warns that this environment does not support act(), once per update.
;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function resetLibrary(): void {
  harness.state.own = [{ ...OWN }]
  harness.state.imported = [
    { ...ALPHA_ONE },
    { ...ALPHA_TWO },
    { ...BETA_ONE },
  ]
  harness.state.promptArgs = [{ name: 'zadanie', required: true }]
  for (const fn of Object.values(harness.api)) fn.mockClear()
}

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  setUiLocaleCache('en')
  resetLibrary()
  copied.length = 0
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text)
      },
    },
  })
  useStore.setState({
    vault: { open: true, snapshots: 0 },
    route: 'skills',
    agentPick: { skills: [], prompts: [], categories: [] },
    toasts: [],
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  if (root) act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

function Pages() {
  const route = useStore((s) => s.route)
  if (route === 'prompts') return <Prompts />
  return <Skills />
}

async function render(node: ReactNode): Promise<void> {
  await act(async () => {
    root?.render(node)
  })
}

async function settle(probe: () => void): Promise<void> {
  await vi.waitFor(probe, { timeout: 4000 })
}

function buttonByAria(name: string): HTMLButtonElement {
  const el = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name)
  if (!el) {
    const have = [...document.querySelectorAll('button')]
      .map((b) => b.getAttribute('aria-label') || b.textContent?.trim())
      .join(' | ')
    throw new Error(`no button "${name}". Have: ${have}`)
  }
  return el as HTMLButtonElement
}

function buttonByText(name: string): HTMLButtonElement {
  const el = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes(name))
  if (!el) throw new Error(`no button text "${name}"`)
  return el as HTMLButtonElement
}

async function clickEl(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click()
  })
}

async function clickCheckbox(name: string): Promise<void> {
  const el = [...document.querySelectorAll('input[type="checkbox"]')].find((input) =>
    (input.getAttribute('aria-label') ?? '').endsWith(`: ${name}`),
  )
  if (!el) {
    const have = [...document.querySelectorAll('input')].map((i) => i.getAttribute('aria-label')).join(' | ')
    throw new Error(`no checkbox "${name}". Have: ${have}`)
  }
  await clickEl(el as HTMLElement)
}

function rowOf(title: string): HTMLElement {
  const btn = buttonByAria(title)
  if (!btn.parentElement) throw new Error(`row "${title}" has no parent`)
  return btn.parentElement
}

async function clickInRow(title: string, label: string): Promise<void> {
  const btn = [...rowOf(title).querySelectorAll('button')].find((b) => (b.textContent ?? '').includes(label))
  if (!btn) throw new Error(`no "${label}" in row "${title}"`)
  await clickEl(btn)
}

async function go(route: 'skills' | 'prompts'): Promise<void> {
  await act(async () => {
    useStore.getState().setRoute(route)
  })
}

describe('S4 deleted skill and stale prompt arguments', () => {
  it('copies a pointer that omits the deleted skill and uses the saved arguments, after Skills → Prompts → Skills', async () => {
    await render(<Pages />)
    await settle(() => {
      if (!document.body.textContent?.includes('own-skill')) throw new Error('skills not listed')
    })

    await clickCheckbox('alpha')
    await clickCheckbox('beta')
    await clickCheckbox('own-skill')
    await clickEl(buttonByAria('alpha'))
    await settle(() => {
      if (!document.body.textContent?.includes('alpha-one')) throw new Error('category alpha not open')
    })
    await clickCheckbox('alpha-one')
    await clickEl(buttonByText('All categories'))
    await settle(() => {
      if (!document.body.textContent?.includes('beta')) throw new Error('categories not back')
    })
    await clickEl(buttonByAria('beta'))
    await settle(() => {
      if (!document.body.textContent?.includes('beta-one')) throw new Error('category beta not open')
    })
    await clickCheckbox('beta-one')

    await go('prompts')
    await settle(() => {
      if (!document.body.textContent?.includes('/brief')) throw new Error('prompts not listed')
    })
    await clickCheckbox('/brief')

    await go('skills')
    await settle(() => {
      if (!buttonByAria('alpha')) throw new Error('skills list not back')
    })
    await clickEl(buttonByAria('alpha'))
    await settle(() => {
      if (!document.body.textContent?.includes('alpha-one')) throw new Error('alpha-one missing before delete')
    })
    await clickInRow('alpha-one', 'Delete')
    await clickInRow('alpha-one', 'Sure?')
    await settle(() => {
      const calls = useStore.getState().agentPick.skills.map((s) => s.call)
      if (calls.includes('alpha/alpha-one')) throw new Error(`still picked: ${calls.join(', ')}`)
    })

    await go('prompts')
    await settle(() => {
      if (!document.body.textContent?.includes('/brief')) throw new Error('prompt list not back')
    })
    await clickInRow('/brief', 'Edit')
    await settle(() => {
      if (!document.querySelector('textarea')) throw new Error('editor did not open')
    })
    const area = document.querySelector('textarea') as HTMLTextAreaElement
    const next = [
      '---',
      'description: Brief',
      'arguments:',
      '  - name: temat',
      '    required: true',
      '  - name: ton',
      '    required: false',
      '---',
      '{{temat}} {{ton}}',
      '',
    ].join('\n')
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
      proto?.set?.call(area, next)
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const save = buttonByText('Save to the vault')
    if (save.hasAttribute('disabled') || (save as HTMLButtonElement).disabled) {
      throw new Error('save stayed disabled')
    }
    await clickEl(save)
    await settle(() => {
      const args = useStore.getState().agentPick.prompts[0]?.arguments.map((a) => a.name).join(',')
      if (args !== 'temat,ton') throw new Error(`arguments are ${args ?? '(none)'}`)
    })

    await go('skills')
    await go('prompts')
    await go('skills')
    await settle(() => {
      if (!document.body.textContent?.includes('Copy reference')) throw new Error('pick bar missing after tab switch')
    })

    const pick = useStore.getState().agentPick
    expect(pick.skills.map((s) => s.call)).toEqual(['own-skill', 'beta/beta-one'])
    expect(pick.categories.map((c) => c.name)).toEqual(['alpha', 'beta'])
    expect(pick.prompts).toEqual([
      {
        name: 'brief',
        arguments: [
          { name: 'temat', required: true },
          { name: 'ton', required: false },
        ],
      },
    ])

    await clickEl(buttonByText('Copy reference'))
    expect(copied).toEqual([
      'Pomnia MCP: get_skill own-skill, beta/beta-one; get_prompt brief. Categories "alpha", "beta" are in Pomnia. Call list_skills { category: "alpha" }, list_skills { category: "beta" }, then get_skill for each skill you need.\ntemat: \nton: \n',
    ])
    expect(copied[0]).not.toContain('alpha-one')
    expect(copied[0]).not.toContain('zadanie')
  })
})

function KeyboardLibrary() {
  const [open, setOpen] = useState(false)
  const pickedCategories = useStore((s) => s.agentPick.categories)
  const pickedSkills = useStore((s) => s.agentPick.skills)
  const togglePickCategory = useStore((s) => s.togglePickCategory)
  if (open) {
    return (
      <>
        <button type="button" onClick={() => setOpen(false)}>
          All categories
        </button>
        <ListRow
          title="nmap"
          subtitle="ports"
          copyText="Pomnia MCP: get_skill alpha/nmap\n"
          onTogglePick={() =>
            useStore.getState().togglePickSkill({ key: 'cli/alpha/nmap/SKILL.md', call: 'alpha/nmap' })
          }
          picked={pickedSkills.some((s) => s.key === 'cli/alpha/nmap/SKILL.md')}
        />
        <AgentPickBar />
      </>
    )
  }
  return (
    <>
      <ListRow
        title="Alpha"
        subtitle="2 skills"
        onOpen={() => setOpen(true)}
        copyText={'Pomnia MCP: category "Alpha" is in Pomnia.\n'}
        onTogglePick={() => togglePickCategory('Alpha')}
        picked={categoryIsPicked(pickedCategories, 'Alpha')}
        pickLabel="Add this category to the shared reference"
      />
      <ListRow
        title="Zażółć"
        subtitle="1 skill"
        onOpen={() => setOpen(true)}
        copyText={'Pomnia MCP: category "Zażółć" is in Pomnia.\n'}
        onTogglePick={() => togglePickCategory('Zażółć')}
        picked={categoryIsPicked(pickedCategories, 'Zażółć')}
        pickLabel="Add this category to the shared reference"
      />
      <AgentPickBar />
    </>
  )
}

function tabbables(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]')].filter(
    (el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.isConnected,
  )
}

async function tab(): Promise<HTMLElement> {
  const list = tabbables()
  const current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const index = current ? list.indexOf(current) : -1
  const next = list[index + 1]
  if (!next) throw new Error(`no next tab stop after ${index} of ${list.length}`)
  await act(async () => {
    next.focus()
  })
  return next
}

/** Keyboard activation. A button's Enter and a checkbox's Space fire click; the test never points. */
async function press(key: string): Promise<void> {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) throw new Error('nothing focused')
  const before = el instanceof HTMLInputElement ? el.checked : undefined
  let prevented = false
  await act(async () => {
    const down = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    el.dispatchEvent(down)
    prevented = down.defaultPrevented
  })
  if (prevented) return
  if (el instanceof HTMLInputElement && el.type === 'checkbox' && key === ' ' && el.checked === before) {
    await clickEl(el)
    return
  }
  if (el instanceof HTMLButtonElement && (key === 'Enter' || key === ' ') && !prevented) {
    await clickEl(el)
  }
}

describe('S6 keyboard rows and named checkboxes', () => {
  it('tabs, toggles with Space, opens with Enter, goes back, and copies — with no pointer', async () => {
    await render(<KeyboardLibrary />)

    const boxes = [...document.querySelectorAll('input[type="checkbox"]')].map((el) => el.getAttribute('aria-label'))
    expect(boxes).toEqual([
      'Add this category to the shared reference: Alpha',
      'Add this category to the shared reference: Zażółć',
    ])
    expect(new Set(boxes).size).toBe(boxes.length)

    for (const button of document.querySelectorAll('button')) {
      expect(button.querySelector('button, input, textarea, select, a')).toBeNull()
    }
    expect(buttonByAria('Alpha').tagName).toBe('BUTTON')
    expect(buttonByAria('Alpha').querySelector('input')).toBeNull()

    const first = await tab()
    expect(first.getAttribute('aria-label')).toContain('Alpha')
    expect(first.tagName).toBe('INPUT')
    await press(' ')
    expect(useStore.getState().agentPick.categories.map((c) => c.name)).toEqual(['Alpha'])
    expect(document.body.textContent).not.toContain('nmap')

    const text = await tab()
    expect(text.getAttribute('aria-label')).toBe('Alpha')
    expect(text.tagName).toBe('BUTTON')
    await press('Enter')
    expect(document.body.textContent).toContain('nmap')

    const back = await tab()
    expect(back.textContent).toContain('All categories')
    await press('Enter')
    expect(document.body.textContent).not.toContain('nmap')
    expect(useStore.getState().agentPick.categories.map((c) => c.name)).toEqual(['Alpha'])

    let copy: HTMLElement | null = null
    for (let i = 0; i < 8; i++) {
      const el = await tab()
      if ((el.textContent ?? '').includes('Copy reference')) {
        copy = el
        break
      }
    }
    if (!copy) throw new Error('Copy reference was not in the tab order')
    await press('Enter')
    expect(copied[0]).toContain('category "Alpha"')
    expect(copied[0]).not.toContain('Zażółć')
  })
})
