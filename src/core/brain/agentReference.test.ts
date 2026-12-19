// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { describe, expect, it } from 'vitest'

import {
  REFERENCE_PREFIX,
  categoryIsPicked,
  categoryPickId,
  referenceForAgent,
  referenceForCategory,
  skillCallName,
} from './agentReference.js'

describe('skillCallName', () => {
  it('names an own skill bare, from either side of the wire', () => {
    expect(skillCallName({ kind: 'own', name: 'build-our-way' })).toBe('build-our-way')
    expect(skillCallName({ kind: 'brain', name: 'build-our-way' })).toBe('build-our-way')
  })

  it('names a categorised package with its category, whatever else shares the name', () => {
    // `category/name` never looks in brain/, and one category cannot hold the
    // same name twice, so this is exact without knowing the catalogue.
    expect(skillCallName({ kind: 'cli', name: 'art-of-war-skill', category: 'strategy' })).toBe(
      'strategy/art-of-war-skill',
    )
  })

  it('refuses to name an uncategorised package, from Mini or from the desktop', () => {
    // On the live server, 5 of 5 sampled uncategorised packages had a filed
    // twin, so their bare names came back "ambiguous". The caller copies the
    // text rather than hand an agent a reference that fails.
    expect(skillCallName({ kind: 'cli', name: '01-recon-osint' })).toBeNull()
    expect(skillCallName({ kind: 'imported', name: 'nmap-recon' })).toBeNull()
  })
})

describe('referenceForAgent', () => {
  it('keeps a fixed prefix, because agent rules are taught to look for it', () => {
    expect(REFERENCE_PREFIX).toBe('Pomnia MCP:')
  })

  it('names one skill on one line', () => {
    expect(referenceForAgent({ skills: ['build-our-way'], prompts: [] })).toBe(
      'Pomnia MCP: get_skill build-our-way\n',
    )
  })

  it('mixes skills and prompts, with arguments last so the typing happens at the end', () => {
    const out = referenceForAgent({
      skills: ['build-our-way', 'strategy/art-of-war-skill'],
      prompts: [{ name: 'oszczedny-kod', arguments: [{ name: 'zadanie', required: true }] }],
    })
    expect(out).toBe(
      'Pomnia MCP: get_skill build-our-way, strategy/art-of-war-skill; get_prompt oszczedny-kod\nzadanie: \n',
    )
  })

  it('offers a line for an optional argument too', () => {
    const out = referenceForAgent({
      skills: [],
      prompts: [
        {
          name: 'zglos-blad',
          arguments: [
            { name: 'objaw', required: true },
            { name: 'kiedy', required: false },
          ],
        },
      ],
    })
    expect(out).toBe('Pomnia MCP: get_prompt zglos-blad\nobjaw: \nkiedy: \n')
  })

  it('says whose argument it is when two prompts use the same name', () => {
    const out = referenceForAgent({
      skills: [],
      prompts: [
        { name: 'a', arguments: [{ name: 'temat', required: true }] },
        {
          name: 'b',
          arguments: [
            { name: 'temat', required: true },
            { name: 'ton', required: false },
          ],
        },
      ],
    })
    expect(out).toBe('Pomnia MCP: get_prompt a, b\ntemat (a): \ntemat (b): \nton: \n')
  })

  it('gives nothing when nothing is picked', () => {
    expect(referenceForAgent({ skills: [], prompts: [] })).toBe('')
  })
})

describe('referenceForCategory', () => {
  it('names the category and tells the agent to load it from Pomnia', () => {
    expect(referenceForCategory('cyber-mukul')).toBe(
      'Pomnia MCP: category "cyber-mukul" is in Pomnia. Call list_skills { category: "cyber-mukul" }, then get_skill for each skill you need.\n',
    )
  })

  it('stays a pointer: one line, no skill bodies, no token', () => {
    const out = referenceForCategory('strategy')
    expect(out.startsWith(`${REFERENCE_PREFIX} `)).toBe(true)
    expect(out.endsWith('\n')).toBe(true)
    expect(out.slice(0, -1)).not.toContain('\n')
    expect(out).not.toMatch(/SKILL\.md|Bearer|btk_|token/i)
    expect(out.length).toBeLessThan(400)
  })

  it('quotes a category so a space or a quote stays one argument', () => {
    expect(referenceForCategory('art of war')).toContain('category "art of war"')
    expect(referenceForCategory('say "hi"')).toContain('category "say \\"hi\\""')
    expect(referenceForCategory('a\nb').slice(0, -1)).not.toContain('\n')
  })

  it('refuses a name that is not a category list_skills can open', () => {
    expect(referenceForCategory('')).toBe('')
    expect(referenceForCategory('   ')).toBe('')
    expect(referenceForCategory('(uncategorised)')).toBe('')
    expect(referenceForCategory('  (uncategorised)  ')).toBe('')
  })
})

describe('referenceForAgent categories', () => {
  it('names two categories in one pointer and tells the agent to list each', () => {
    expect(referenceForAgent({ skills: [], prompts: [], categories: ['cyber-mukul', 'strategy'] })).toBe(
      'Pomnia MCP: categories "cyber-mukul", "strategy" are in Pomnia. Call list_skills { category: "cyber-mukul" }, list_skills { category: "strategy" }, then get_skill for each skill you need.\n',
    )
  })

  it('mixes one skill with two categories on the same line', () => {
    expect(
      referenceForAgent({
        skills: ['build-our-way'],
        prompts: [],
        categories: ['cyber-mukul', 'strategy'],
      }),
    ).toBe(
      'Pomnia MCP: get_skill build-our-way. Categories "cyber-mukul", "strategy" are in Pomnia. Call list_skills { category: "cyber-mukul" }, list_skills { category: "strategy" }, then get_skill for each skill you need.\n',
    )
  })

  it('drops the uncategorised sentinel and a repeated name', () => {
    expect(
      referenceForAgent({
        skills: [],
        prompts: [],
        categories: ['(uncategorised)', '  ', 'strategy', 'strategy'],
      }),
    ).toBe(referenceForCategory('strategy'))
  })

  it('stays a pointer with no token when categories are mixed in', () => {
    const out = referenceForAgent({
      skills: ['build-our-way'],
      prompts: [{ name: 'oszczedny-kod', arguments: [{ name: 'zadanie', required: true }] }],
      categories: ['trading'],
    })
    expect(out).toBe(
      'Pomnia MCP: get_skill build-our-way; get_prompt oszczedny-kod. Category "trading" is in Pomnia. Call list_skills { category: "trading" }, then get_skill for each skill you need.\nzadanie: \n',
    )
    expect(out).not.toMatch(/Bearer|btk_|token/i)
    expect(out).not.toContain('SKILL.md')
  })

  it('leaves a skill-only reference unchanged when no category is picked', () => {
    expect(referenceForAgent({ skills: ['build-our-way'], prompts: [], categories: [] })).toBe(
      'Pomnia MCP: get_skill build-our-way\n',
    )
  })
})

/**
 * What `get_skill` compares after `parseStr` trims the argument and `findSkill`
 * splits on the first `/`, then lowercases the category. Mirrors
 * packages/brain-core/src/mcp/tools/skills.ts — the name in the pointer has to
 * be that string, not a trimmed alias of the folder.
 */
function serverSkillLookup(call: string): { category: string; name: string } {
  const name = call.trim()
  const slash = name.indexOf('/')
  return {
    category: (slash < 0 ? name : name.slice(0, slash)).toLowerCase(),
    name: slash < 0 ? name : name.slice(slash + 1),
  }
}

function contentLines(reference: string): string[] {
  expect(reference.endsWith('\n')).toBe(true)
  return reference.slice(0, -1).split('\n')
}

/** Skill tokens in the head line, with JSON strings decoded. A comma inside quotes is not a separator. */
function skillCallsIn(reference: string): string[] {
  const head = contentLines(reference)[0] ?? ''
  const at = head.indexOf('get_skill ')
  if (at < 0) return []
  let rest = head.slice(at + 'get_skill '.length)
  let i = 0
  while (i < rest.length) {
    if (rest[i] === '"') {
      i++
      while (i < rest.length) {
        if (rest[i] === '\\') {
          i += 2
          continue
        }
        if (rest[i] === '"') {
          i++
          break
        }
        i++
      }
      continue
    }
    if (rest.startsWith('; ', i) || rest.startsWith('. Category', i) || rest.startsWith('. Categories', i)) {
      rest = rest.slice(0, i)
      break
    }
    i++
  }
  const calls: string[] = []
  i = 0
  while (i < rest.length) {
    if (rest[i] === ' ') {
      i++
      continue
    }
    if (rest[i] === '"') {
      let j = i + 1
      let raw = '"'
      while (j < rest.length) {
        const ch = rest[j]
        raw += ch
        j++
        if (ch === '\\') {
          if (j < rest.length) {
            raw += rest[j]
            j++
          }
          continue
        }
        if (ch === '"') break
      }
      calls.push(JSON.parse(raw))
      i = j
      if (rest.startsWith(', ', i)) i += 2
      continue
    }
    let j = i
    while (j < rest.length && !rest.startsWith(', ', j)) j++
    calls.push(rest.slice(i, j))
    i = j
    if (rest.startsWith(', ', i)) i += 2
  }
  return calls
}

describe('unusual category names', () => {
  const edges = ['', '   ', ' Team ', 'A, B', 'Zażółć', 'line\nbreak'] as const

  it('keeps the folder id the checkbox compares, and drops only blanks', () => {
    expect(categoryPickId('')).toBeNull()
    expect(categoryPickId('   ')).toBeNull()
    expect(categoryPickId('  (uncategorised)  ')).toBeNull()
    expect(categoryIsPicked([{ name: '   ' }], '   ')).toBe(false)
    expect(categoryPickId(' Team ')).toBe(' Team ')
    // The store used to trim. The checkbox still has the folder, so those two disagreed.
    expect(categoryIsPicked([{ name: 'Team' }], ' Team ')).toBe(false)
    expect(categoryIsPicked([{ name: ' Team ' }], ' Team ')).toBe(true)
    for (const category of ['A, B', 'Zażółć', 'line\nbreak'] as const) {
      expect(categoryPickId(category)).toBe(category)
      expect(categoryIsPicked([{ name: category }], category)).toBe(true)
      expect(categoryIsPicked([{ name: category + ' ' }], category)).toBe(false)
    }
    expect(edges).toHaveLength(6)
  })

  it('encodes each edge as one line the server can resolve, or as nothing', () => {
    expect(referenceForCategory('')).toBe('')
    expect(referenceForCategory('   ')).toBe('')
    expect(skillCallName({ kind: 'cli', name: 'nmap', category: '' })).toBeNull()
    expect(skillCallName({ kind: 'cli', name: 'nmap', category: '   ' })).toBeNull()

    for (const category of [' Team ', 'A, B', 'Zażółć', 'line\nbreak'] as const) {
      const call = skillCallName({ kind: 'cli', name: 'nmap', category })
      expect(call).toBe(`${category}/nmap`)
      const pointer = referenceForCategory(category)
      const lines = contentLines(pointer)
      expect(lines).toHaveLength(1)
      expect(lines[0]).not.toContain('\n')
      // The category argument is the folder, JSON-quoted, not a trimmed alias.
      expect(pointer).toContain(`{ category: ${JSON.stringify(category)} }`)
      expect(JSON.parse(JSON.stringify(category))).toBe(category)
      const skillLine = referenceForAgent({ skills: [call!], prompts: [], categories: [category] })
      expect(contentLines(skillLine)).toHaveLength(1)
      expect(skillCallsIn(skillLine)).toEqual([call])
      // Names trim does not eat are what findSkill compares. ` Team ` is kept
      // in the pointer anyway: trimming it would name a different folder.
      if (category === category.trim()) {
        expect(serverSkillLookup(call!)).toEqual({ category: category.toLowerCase(), name: 'nmap' })
      } else {
        expect(call).toBe(' Team /nmap')
        expect(serverSkillLookup('Team/nmap').category).not.toBe(' team ')
      }
    }
  })

  it('mixes a category, a skill from it, and a prompt without splitting the line', () => {
    const category = 'A, B'
    const call = skillCallName({ kind: 'cli', name: 'nmap', category })
    const out = referenceForAgent({
      skills: [call!],
      prompts: [{ name: 'oszczedny-kod', arguments: [{ name: 'zadanie', required: true }] }],
      categories: [category],
    })
    const lines = contentLines(out)
    expect(lines).toHaveLength(2)
    expect(lines[1]).toBe('zadanie: ')
    expect(lines[0]).toContain('; get_prompt oszczedny-kod. Category ')
    expect(lines[0]).toContain(JSON.stringify(category))
    expect(skillCallsIn(out)).toEqual(['A, B/nmap'])
    expect(serverSkillLookup(skillCallsIn(out)[0])).toEqual({ category: 'a, b', name: 'nmap' })
    expect(categoryIsPicked([{ name: category }], category)).toBe(true)
    expect(out).not.toMatch(/Bearer|btk_|token/i)

    const newline = 'line\nbreak'
    const newlineCall = skillCallName({ kind: 'cli', name: 'nmap', category: newline })!
    const mixed = referenceForAgent({
      skills: [newlineCall, 'build-our-way'],
      prompts: [{ name: 'brief', arguments: [{ name: 'temat', required: true }] }],
      categories: [newline, 'Zażółć'],
    })
    const mixedLines = contentLines(mixed)
    expect(mixedLines).toHaveLength(2)
    expect(mixedLines[0]).not.toContain('\n')
    expect(skillCallsIn(mixed)).toEqual([newlineCall, 'build-our-way'])
    expect(mixedLines[0]).toContain('; get_prompt brief. Categories ')
    expect(mixed).toContain(JSON.stringify(newline))
    expect(mixed).toContain(JSON.stringify('Zażółć'))
  })
})
