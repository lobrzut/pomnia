import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  createPrompt,
  createSkillPackage,
  deletePrompt,
  deleteSkill,
  isSafePromptName,
  isSafeSkillRel,
  listPrompts,
  readPrompt,
  readSkill,
  writePrompt,
  writeSkill,
} from './library.js'

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

let vault: string
let skills: string

beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), 'pomnia-lib-'))
  skills = join(vault, 'skills')
  mkdirSync(join(skills, 'brain'), { recursive: true })
  mkdirSync(join(skills, 'cli', 'cyber', 'nmap-recon'), { recursive: true })
  writeFileSync(join(skills, 'brain', 'build-our-way.md'), 'brain body\n')
  writeFileSync(join(skills, 'cli', 'cyber', 'nmap-recon', 'SKILL.md'), 'cli body\n')
  mkdirSync(join(vault, 'prompts'), { recursive: true })
  writeFileSync(join(vault, 'prompts', 'zglos-blad.md'), '---\ndescription: d\n---\n{{objaw}}\n')
})

afterEach(() => {
  rmSync(vault, { recursive: true, force: true })
})

describe('skill paths', () => {
  it('accepts the three real shapes', () => {
    expect(isSafeSkillRel('brain/x.md')).toBe(true)
    expect(isSafeSkillRel('cli/x/SKILL.md')).toBe(true)
    expect(isSafeSkillRel('cli/cat/x/SKILL.md')).toBe(true)
  })

  it('refuses anything that could write outside the skills root', () => {
    // Each of these arrives from a window on a laptop and names a file on the
    // server. Refused, not normalised — normalising an escape makes it work.
    for (const bad of [
      '../USER.md',
      'brain/../../USER.md',
      'cli/x/../../../etc/passwd',
      '/etc/passwd',
      'brain\\x.md',
      'cli//SKILL.md',
      'sessions/note.md',
      'brain/x.txt',
      'cli/x/README.md',
      'cli/a/b/c/SKILL.md',
      '_backups/x/SKILL.md',
      'cli/_backups/x/SKILL.md',
      '',
    ]) {
      expect(isSafeSkillRel(bad), bad).toBe(false)
    }
  })

  it('refuses the traversal at the read and write door too, not only in the checker', () => {
    expect(readSkill(skills, '../../etc/passwd')).toMatchObject({ error: 'bad-path' })
    expect(writeSkill(skills, '../../etc/passwd', 'x')).toMatchObject({ error: 'bad-path' })
  })
})

describe('skills', () => {
  it('reads both layouts', () => {
    expect(readSkill(skills, 'brain/build-our-way.md')).toMatchObject({ content: 'brain body\n' })
    expect(readSkill(skills, 'cli/cyber/nmap-recon/SKILL.md')).toMatchObject({ content: 'cli body\n' })
  })

  it('says not-found rather than inventing an empty file', () => {
    expect(readSkill(skills, 'brain/nope.md')).toMatchObject({ error: 'not-found' })
  })

  it('writes and reports whether anything changed', () => {
    const first = writeSkill(skills, 'brain/build-our-way.md', 'new body\n')
    expect(first).toMatchObject({ unchanged: false })
    expect(readFileSync(join(skills, 'brain', 'build-our-way.md'), 'utf8')).toBe('new body\n')
    // An identical save must not touch mtime — every replica would refetch it.
    expect(writeSkill(skills, 'brain/build-our-way.md', 'new body\n')).toMatchObject({ unchanged: true })
  })

  it('will not create a skill that does not exist', () => {
    expect(writeSkill(skills, 'brain/invented.md', 'x')).toMatchObject({ error: 'not-found' })
    expect(existsSync(join(skills, 'brain', 'invented.md'))).toBe(false)
  })
})

describe('createSkillPackage — the one door that may create', () => {
  const pkg = [
    { path: 'SKILL.md', content: '---\nname: x\ndescription: d\n---\n# X\n' },
    { path: 'chapters/ch01-a.md', content: '# A\n' },
  ]

  it('writes a whole package at once', () => {
    const r = createSkillPackage(skills, 'cli/ksiazki/nowa', pkg)
    expect(r).toMatchObject({ path: 'cli/ksiazki/nowa', files: 2 })
    expect(readFileSync(join(skills, 'cli', 'ksiazki', 'nowa', 'SKILL.md'), 'utf8')).toContain('name: x')
    expect(existsSync(join(skills, 'cli', 'ksiazki', 'nowa', 'chapters', 'ch01-a.md'))).toBe(true)
  })

  it('refuses rather than merging into an existing skill', () => {
    // A re-import must not half-replace a skill someone has since edited.
    createSkillPackage(skills, 'cli/ksiazki/nowa', pkg)
    const again = createSkillPackage(skills, 'cli/ksiazki/nowa', pkg)
    expect(again).toMatchObject({ error: 'bad-path' })
    expect((again as { detail: string }).detail).toContain('already exists')
  })

  it('insists on a SKILL.md — a package without one is not a skill', () => {
    expect(createSkillPackage(skills, 'cli/ksiazki/bez', [{ path: 'chapters/a.md', content: 'x' }]))
      .toMatchObject({ error: 'bad-path' })
    expect(existsSync(join(skills, 'cli', 'ksiazki', 'bez'))).toBe(false)
  })

  it('leaves nothing behind when a member is rejected', () => {
    const bad = [...pkg, { path: '../../escape.md', content: 'x' }]
    expect(createSkillPackage(skills, 'cli/ksiazki/czesc', bad)).toMatchObject({ error: 'bad-path' })
    expect(existsSync(join(skills, 'cli', 'ksiazki', 'czesc'))).toBe(false)
  })

  it('refuses a member nested more than one level', () => {
    const deep = [...pkg, { path: 'a/b/c.md', content: 'x' }]
    expect(createSkillPackage(skills, 'cli/ksiazki/gleboko', deep)).toMatchObject({ error: 'bad-path' })
  })

  it('refuses a directory that is not a legal skill location', () => {
    for (const dir of ['sessions/x', 'cli', 'brain/x', 'cli/a/b/c', '../out']) {
      expect(createSkillPackage(skills, dir, pkg), dir).toMatchObject({ error: 'bad-path' })
    }
  })

  it('leaves no staging directory when it refuses', () => {
    createSkillPackage(skills, 'cli/ksiazki/x', pkg)
    createSkillPackage(skills, 'cli/ksiazki/x', pkg)
    const left = readdirSync(join(skills, 'cli', 'ksiazki')).filter((n) => n.includes('.incoming-'))
    expect(left).toEqual([])
  })
})

describe('deleteSkill', () => {
  it('removes a brain skill file', () => {
    expect(deleteSkill(skills, 'brain/build-our-way.md')).toMatchObject({ path: 'brain/build-our-way.md' })
    expect(existsSync(join(skills, 'brain', 'build-our-way.md'))).toBe(false)
    // The folder the file lived in is shared with every other brain skill.
    expect(existsSync(join(skills, 'brain'))).toBe(true)
  })

  it('removes the whole package directory for a cli skill', () => {
    // A cli skill is its directory. Deleting only SKILL.md would leave a folder
    // that no longer lists as a skill and that nothing can reach to clean up.
    writeFileSync(join(skills, 'cli', 'cyber', 'nmap-recon', 'notes.md'), 'extra\n')
    expect(deleteSkill(skills, 'cli/cyber/nmap-recon/SKILL.md')).toMatchObject({
      path: 'cli/cyber/nmap-recon/SKILL.md',
    })
    expect(existsSync(join(skills, 'cli', 'cyber', 'nmap-recon'))).toBe(false)
    // The category survives — it holds other packages.
    expect(existsSync(join(skills, 'cli', 'cyber'))).toBe(true)
  })

  it('refuses a path that could delete something else', () => {
    for (const bad of ['../../etc', 'cli/cyber', 'cli', 'brain', 'sessions/a.md', '']) {
      expect(deleteSkill(skills, bad), bad).toMatchObject({ error: 'bad-path' })
    }
    expect(existsSync(join(skills, 'cli', 'cyber'))).toBe(true)
    expect(existsSync(join(skills, 'brain'))).toBe(true)
  })

  it('says not-found instead of reporting a success that removed nothing', () => {
    expect(deleteSkill(skills, 'brain/never-existed.md')).toMatchObject({ error: 'not-found' })
  })
})

describe('deletePrompt', () => {
  it('removes the file', () => {
    expect(deletePrompt(vault, 'zglos-blad')).toMatchObject({ name: 'zglos-blad' })
    expect(listPrompts(vault)).toEqual([])
  })

  it('refuses a name that points outside the library', () => {
    expect(deletePrompt(vault, '../USER')).toMatchObject({ error: 'bad-path' })
  })

  it('says not-found for a prompt that is not there', () => {
    expect(deletePrompt(vault, 'nieistniejacy')).toMatchObject({ error: 'not-found' })
  })
})

describe('prompt names', () => {
  it('takes a plain stem and nothing with a path in it', () => {
    expect(isSafePromptName('zglos-blad')).toBe(true)
    expect(isSafePromptName('a_b.c-1')).toBe(true)
    for (const bad of ['../x', 'a/b', '', '.hidden', 'x.md', 'a..b', 'ą-ę']) {
      expect(isSafePromptName(bad), bad).toBe(false)
    }
  })
})

describe('prompts', () => {
  it('lists with the argument signature, not the body', () => {
    const list = listPrompts(vault)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ name: 'zglos-blad', description: 'd' })
    expect(list[0].arguments).toEqual([{ name: 'objaw', required: true }])
    expect(JSON.stringify(list)).not.toContain('{{objaw}}')
  })

  it('reads by file stem so the editor can write back what it opened', () => {
    expect(readPrompt(vault, 'zglos-blad')).toMatchObject({ content: expect.stringContaining('{{objaw}}') })
  })

  it('updates an existing prompt and does not claim to have created it', () => {
    const r = writePrompt(vault, 'zglos-blad', '---\ndescription: n\n---\nnowa\n')
    expect(r).toMatchObject({ name: 'zglos-blad', created: false, unchanged: false })
    expect(readPrompt(vault, 'zglos-blad')).toMatchObject({ content: expect.stringContaining('nowa') })
  })

  it('will not create a prompt that does not exist', () => {
    expect(writePrompt(vault, 'brand-new', 'x\n')).toMatchObject({ error: 'not-found' })
    expect(existsSync(join(vault, 'prompts', 'brand-new.md'))).toBe(false)
  })

  it('refuses a name that would escape the prompts directory', () => {
    expect(writePrompt(vault, '../USER', 'x')).toMatchObject({ error: 'bad-path' })
    expect(createPrompt(vault, '../USER', 'x')).toMatchObject({ error: 'bad-path' })
    expect(existsSync(join(vault, 'USER.md'))).toBe(false)
  })
})

describe('createPrompt — the door that may create', () => {
  const template = '---\ndescription: \n---\n'

  it('creates a prompt, and says so', () => {
    const r = createPrompt(vault, 'nowy', '---\ndescription: n\n---\nbody\n')
    expect(r).toMatchObject({ created: true, name: 'nowy' })
    expect(listPrompts(vault).map((p) => p.name)).toEqual(['nowy', 'zglos-blad'])
  })

  it('creates the directory when the library is empty', () => {
    const empty = mkdtempSync(join(tmpdir(), 'pomnia-empty-'))
    try {
      expect(createPrompt(empty, 'first', 'body\n')).toMatchObject({ created: true })
      expect(listPrompts(empty)).toHaveLength(1)
    } finally {
      rmSync(empty, { recursive: true, force: true })
    }
  })

  it('refuses a second create and leaves the stored bytes and their hash untouched', () => {
    // The bug: "add" sent the empty template through the edit write, so typing
    // an existing name replaced the prompt and the UI still said it was created.
    const original = '---\ndescription: kept\n---\nDo not lose this.\n'
    expect(createPrompt(vault, 'kept', original)).toMatchObject({ created: true })
    const file = join(vault, 'prompts', 'kept.md')
    const before = readFileSync(file)
    const beforeHash = sha256(before)
    const beforeMtime = statSync(file).mtimeMs

    const again = createPrompt(vault, 'kept', template)
    expect(again).toMatchObject({ error: 'conflict', detail: 'already exists: kept' })

    const after = readFileSync(file)
    expect(after.equals(before)).toBe(true)
    expect(after.toString('utf8')).toBe(original)
    expect(sha256(after)).toBe(beforeHash)
    expect(statSync(file).mtimeMs).toBe(beforeMtime)
    expect(readFileSync(file, 'utf8')).not.toBe(template)
  })

  it('still lets an edit change the prompt after a refused create', () => {
    const original = '---\ndescription: kept\n---\nfirst\n'
    createPrompt(vault, 'kept', original)
    expect(createPrompt(vault, 'kept', template)).toMatchObject({ error: 'conflict' })
    const edited = writePrompt(vault, 'kept', '---\ndescription: kept\n---\nedited\n')
    expect(edited).toMatchObject({ created: false, unchanged: false })
    expect(readFileSync(join(vault, 'prompts', 'kept.md'), 'utf8')).toContain('edited')
  })

  it('does not leave a file behind when the body is too large or the name is illegal', () => {
    const huge = 'x'.repeat(1024 * 1024 + 1)
    expect(createPrompt(vault, 'huge', huge)).toMatchObject({ error: 'too-large' })
    expect(existsSync(join(vault, 'prompts', 'huge.md'))).toBe(false)
    expect(createPrompt(vault, '../USER', 'x')).toMatchObject({ error: 'bad-path' })
    expect(existsSync(join(vault, 'USER.md'))).toBe(false)
  })
})
