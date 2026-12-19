// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * A reference to skills and prompts, for an agent that has Pomnia connected.
 *
 * Copying a skill's text into a chat works everywhere, but it freezes a
 * snapshot, and mixing three of them means pasting three documents. An agent
 * with Pomnia's MCP server already has `get_skill` and `get_prompt`, so a line
 * naming what to load is enough: it resolves to the current version, and
 * `get_prompt` fills the arguments on the server. Measured against the live
 * server on 2026-09-13 — `get_prompt("oszczedny-kod", { zadanie })` came back
 * with the value in place and `missing: []`.
 *
 * It does not save tokens. The text still enters the agent's context, as a
 * tool result instead of a paste. What it saves is the paste.
 *
 * The line is fixed and never translated. `snippet.ts` teaches agents to
 * recognise it, and a prefix that changed with the UI language would be a
 * second convention to teach.
 */

export const REFERENCE_PREFIX = 'Pomnia MCP:'

export interface SkillToName {
  /** `own` and `brain` are the same thing, seen from the desktop and from the server. */
  kind: 'own' | 'brain' | 'imported' | 'cli'
  name: string
  category?: string
}

/**
 * The name `get_skill` resolves to exactly this skill, or null when no name
 * reaches it reliably on the server as deployed.
 *
 * Mirrors the parts of `findSkill` (packages/brain-core/src/mcp/tools/skills.ts)
 * that decide which file answers:
 *
 * - a bare name tries `brain/<name>.md` first, by exact file name, so an own
 *   skill is always its bare name;
 * - `category/name` searches that cli category and never looks in `brain/`,
 *   and one category cannot hold two packages with the same name, so a
 *   categorised package is always `category/name` — no catalogue needed, which
 *   matters because Mini never holds the catalogue.
 *
 * An uncategorised package gets no name. The first version gave it its bare
 * name, and on the live server on 2026-09-14 that failed for every one
 * sampled: 5 of 5 had a filed twin (`01-recon-osint` also lives at
 * `cyber-curriculum/01-recon-osint`), so `get_skill` answered "ambiguous", and a
 * server as deployed offers no other spelling for the flat copy. The row copies
 * the text instead: a reference that fails is worse than a paste that works.
 * Once servers accept exact paths (`cli/<name>/SKILL.md`), that goes here.
 */
export function skillCallName(skill: SkillToName): string | null {
  if (skill.kind === 'own' || skill.kind === 'brain') return skill.name
  // A blank or the uncategorised sentinel is not a folder. ` Team ` is a
  // folder: trimming it to `Team` would name a different one.
  const category = categoryPickId(skill.category)
  if (!category) return null
  return `${category}/${skill.name}`
}

export interface PromptToName {
  name: string
  arguments: readonly { name: string; required: boolean }[]
}

/**
 * One line naming everything to load, then one line per argument to fill.
 *
 *     Pomnia MCP: get_skill build-our-way, security/nmap-recon; get_prompt oszczedny-kod
 *     zadanie:
 *
 * Arguments come last for the reason the text copy puts them last: typing at
 * the end of a paste is one keystroke, typing into the middle of one in a
 * terminal input is not. An optional argument gets a line too — leaving it
 * empty is a choice, and a missing line is not.
 *
 * When two picked prompts both take `temat`, each line says whose it is.
 * "temat:" twice would leave the agent guessing which value goes where.
 *
 * A picked category stays on that same line, after the skill and prompt
 * groups. The sentence names the folder and the `list_skills` call. The
 * skills inside the folder are not pasted.
 */
/**
 * One skill in the `get_skill a, b` list.
 *
 * A bare token is how every plain name has always been written. A comma, a
 * space, or a newline would split that list or the line, so those are a JSON
 * string: one token, one line, and `JSON.parse` is the `category/name`
 * `get_skill` resolves.
 */
function skillPointerToken(call: string): string {
  if (/^[\p{L}\p{N}_./-]+$/u.test(call)) return call
  return JSON.stringify(call)
}

export function referenceForAgent(pick: {
  skills: readonly string[]
  prompts: readonly PromptToName[]
  /** Cli category folders. `(uncategorised)` and blanks are dropped. */
  categories?: readonly string[]
}): string {
  const groups: string[] = []
  if (pick.skills.length) groups.push(`get_skill ${pick.skills.map(skillPointerToken).join(', ')}`)
  if (pick.prompts.length) groups.push(`get_prompt ${pick.prompts.map((p) => p.name).join(', ')}`)

  const uses = new Map<string, number>()
  for (const p of pick.prompts) {
    for (const a of p.arguments) uses.set(a.name, (uses.get(a.name) ?? 0) + 1)
  }
  const slots: string[] = []
  for (const p of pick.prompts) {
    for (const a of p.arguments) {
      slots.push((uses.get(a.name) ?? 0) > 1 ? `${a.name} (${p.name}): ` : `${a.name}: `)
    }
  }

  const cat = categoryClause(categoryNames(pick.categories ?? []), groups.length > 0)
  if (!groups.length && !cat) return ''

  const head = groups.length
    ? `${REFERENCE_PREFIX} ${groups.join('; ')}${cat ? `. ${cat}` : ''}`
    : `${REFERENCE_PREFIX} ${cat}`
  return [head, ...slots].join('\n') + '\n'
}

/**
 * The label `list_skills` uses for cli packages that have no category folder.
 * It is not a folder, so copying it as `{ category }` would send the agent
 * looking for a category that does not exist.
 */
export const UNCATEGORISED_CATEGORY = '(uncategorised)'

/**
 * The folder name the checkbox and the pick store both use.
 *
 * Blank and `(uncategorised)` are not folders `list_skills` can open — padding
 * around the sentinel does not make it one. Anything else is returned unchanged.
 * ` Team ` trimmed to `Team` is a different folder, and the checkbox, which
 * still holds the name on disk, would then disagree with the store.
 */
export function categoryPickId(category: string | undefined | null): string | null {
  if (!category) return null
  const trimmed = category.trim()
  if (!trimmed || trimmed === UNCATEGORISED_CATEGORY) return null
  return category
}

/** True when this folder's checkbox should be ticked. Comparison is the pick id, not a trimmed alias. */
export function categoryIsPicked(picked: readonly { name: string }[], category: string): boolean {
  const id = categoryPickId(category)
  return id !== null && picked.some((p) => p.name === id)
}

/**
 * A pointer to one cli category, for an agent that has Pomnia connected.
 *
 * Pasting every skill in the category freezes a catalogue the server already
 * holds. A category of hundreds is the same context leak `list_skills` was
 * built to avoid: the summary exists so the agent asks for one category and
 * then `get_skill` for the names it needs. This line says where that category
 * lives and which call loads the current list. The skill bodies stay in Pomnia.
 *
 * The line is fixed and never translated, for the same reason as
 * `referenceForAgent`: agent rules are taught one spelling.
 *
 *     Pomnia MCP: category "cyber-mukul" is in Pomnia. Call list_skills { category: "cyber-mukul" }, then get_skill for each skill you need.
 */
/**
 * Folder names `list_skills` can open, in the order given, without blanks,
 * the uncategorised sentinel, or a second copy of a name already listed.
 */
export function categoryNames(categories: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of categories) {
    const name = categoryPickId(raw)
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/**
 * The sentence after `Pomnia MCP:`, or after a period when skills or prompts
 * already occupy the start of the line. One category keeps the singular
 * spelling `referenceForCategory` has always used.
 */
function categoryClause(names: readonly string[], afterSentence: boolean): string {
  if (!names.length) return ''
  const calls = names.map((n) => `list_skills { category: ${JSON.stringify(n)} }`).join(', ')
  const tail = `Call ${calls}, then get_skill for each skill you need.`
  if (names.length === 1) {
    const quoted = JSON.stringify(names[0])
    const word = afterSentence ? 'Category' : 'category'
    return `${word} ${quoted} is in Pomnia. ${tail}`
  }
  const listed = names.map((n) => JSON.stringify(n)).join(', ')
  const word = afterSentence ? 'Categories' : 'categories'
  return `${word} ${listed} are in Pomnia. ${tail}`
}

export function referenceForCategory(category: string): string {
  const clause = categoryClause(categoryNames([category]), false)
  return clause ? `${REFERENCE_PREFIX} ${clause}\n` : ''
}
