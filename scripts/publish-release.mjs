#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Upload the built Windows installer to a GitHub release — with its checksum.
 *
 * Default: create a **draft**. Incomplete drafts never become releases/latest.
 * Pass `--publish` only after every platform is on the tag; that path runs the
 * shared completeness checker and undrafts only when it passes (F10).
 *
 *   node scripts/publish-release.mjs            # create draft
 *   node scripts/publish-release.mjs --publish  # create + promote if complete
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { formatReleaseCommit } from './lib/release-guard.ts'
import { composeReleaseNotes, writeReleaseNotesFile } from './lib/release-notes.ts'
import { preflightReleaseUpload } from './lib/release-preflight.ts'
import {
  collectBrainCoreAssets,
  collectLinuxDesktopAssets,
  collectMiniAssets,
  collectMiniLinuxAssets,
  computeSha256Hex,
  formatSha256Line,
  parseSha256Line,
  validateUpdateManifest,
} from './lib/release-assets.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const wantPublish = args.has('--publish')

function die(msg) {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

function sh(cmd, cmdArgs) {
  return execFileSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8' }).trim()
}

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const tag = `v${version}`
const releaseDir = join(root, 'release')

if (sh('git', ['status', '--porcelain'])) {
  die('working tree is dirty — release assets must match a committed state')
}

const exe = join(releaseDir, `Pomnia-${version}-setup.exe`)
if (!existsSync(exe)) die(`missing ${exe} — run npm run release:win first`)

const latestYml = join(releaseDir, 'latest.yml')
if (!existsSync(latestYml)) die('missing release/latest.yml — electron-builder should emit it beside the installer')
const ymlBody = readFileSync(latestYml, 'utf8')
const ymlCheck = validateUpdateManifest(ymlBody, {
  version,
  mustInclude: [`Pomnia-${version}-setup.exe`],
})
if (!ymlCheck.ok) die(`latest.yml: ${ymlCheck.error} — stale build directory`)

const blockmap = `${exe}.blockmap`
const assets = [exe, latestYml, ...(existsSync(blockmap) ? [blockmap] : [])]

const sha256 = computeSha256Hex(readFileSync(exe))
const shaFile = join(releaseDir, `Pomnia-${version}-setup.exe.sha256`)
writeFileSync(shaFile, formatSha256Line(sha256, `Pomnia-${version}-setup.exe`), 'utf8')
assets.push(shaFile)

const sizeMb = (readFileSync(exe).length / 1024 / 1024).toFixed(2)

const gate = preflightReleaseUpload({ cwd: root, tag, version })
if (!gate.ok) die(gate.error)
const fullSha = gate.head
const commitFile = join(releaseDir, `pomnia-${version}.commit`)
writeFileSync(commitFile, formatReleaseCommit(fullSha), 'utf8')
assets.push(commitFile)

// Optional Linux / brain-core in the same directory — shared validator with attach.
const names = readdirSync(releaseDir)
const hasLinuxDesktop =
  names.some((n) => /\.(AppImage|deb)$/i.test(n) && n !== 'PomniaMini-linux-x64.AppImage') ||
  names.includes('latest-linux.yml')
if (hasLinuxDesktop) {
  const linux = collectLinuxDesktopAssets({ releaseDir, version, requireManifest: true })
  if (!linux.ok) {
    for (const e of linux.errors) console.error(`✗ ${e}`)
    die('refusing to publish with invalid Linux assets in release/')
  }
  assets.push(...linux.assets)
}

const brain = collectBrainCoreAssets({ releaseDir, version })
if (!brain.ok) {
  for (const e of brain.errors) console.error(`✗ ${e}`)
  die('refusing to publish with invalid brain-core assets in release/')
}
if (brain.present) {
  assets.push(...brain.assets)
}

const mini = collectMiniAssets({ releaseDir: join(root, 'release', 'mini'), version })
if (!mini.ok) {
  for (const e of mini.errors) console.error(`✗ ${e}`)
  die('refusing to publish with an invalid Pomnia Mini zip in release/mini/')
}
if (mini.present) {
  assets.push(...mini.assets)
}

// Linux Mini is optional on a Windows-first draft. A present file with a bad
// sidecar is refused. Versions after 0.1.91 still fail promote until both
// files are on the tag.
const miniLinux = collectMiniLinuxAssets({ releaseDir: join(root, 'release', 'mini'), version })
if (miniLinux.present && !miniLinux.ok) {
  for (const e of miniLinux.errors) console.error(`✗ ${e}`)
  die('refusing to publish with an invalid Linux Mini AppImage in release/mini/')
}
if (miniLinux.present) {
  assets.push(...miniLinux.assets)
}

// Deduplicate
const seen = new Set()
for (let i = assets.length - 1; i >= 0; i--) {
  if (seen.has(assets[i])) assets.splice(i, 1)
  else seen.add(assets[i])
}

const digests = []
for (const asset of assets) {
  if (!asset.endsWith('.sha256')) continue
  const parsed = parseSha256Line(readFileSync(asset, 'utf8'))
  if (parsed) digests.push({ file: parsed.fileName, sha256: parsed.hex })
}
const notes = composeReleaseNotes({ version, tag, commit: fullSha, digests })
const notesFile = join(releaseDir, '.release-notes.md')
writeReleaseNotesFile(notesFile, notes)

console.log(`tag        ${tag}`)
console.log(`commit     ${fullSha}`)
console.log(`installer  ${sizeMb} MB`)
console.log(`sha256     ${sha256}`)
console.log(`assets     ${assets.map((a) => a.replace(`${releaseDir}\\`, '').replace(`${releaseDir}/`, '')).join(', ')}`)
console.log(`mode       DRAFT first${wantPublish ? ' (then promote if complete)' : ''}`)

try {
  sh('gh', ['release', 'view', tag])
  die(`release ${tag} already exists — bump the version, or use attach:*-release / promote:release`)
} catch {
  // Not found is the expected path.
}

sh('gh', [
  'release',
  'create',
  tag,
  ...assets,
  '--title',
  `Pomnia ${version}`,
  '--notes-file',
  notesFile,
  '--draft',
])

console.log(`\n✔ release ${tag} created as a draft`)

if (!wantPublish) {
  console.log(
    `  attach other platforms (Pomnia Mini zip: npm run attach:mini-release), then: npm run promote:release -- --tag ${tag}`,
  )
  process.exit(0)
}

try {
  execFileSync(
    process.execPath,
    ['--import', 'tsx', join(root, 'scripts', 'promote-release.mjs'), '--tag', tag],
    {
      cwd: root,
      stdio: 'inherit',
    },
  )
} catch {
  die(
    `${tag} stays a draft — not every platform is on the release yet.\n` +
      '  That is intentional: an incomplete tag must not become releases/latest.\n' +
      '  Attach Linux/macOS/brain-core and the Pomnia Mini zip, then npm run promote:release -- --tag ' +
      tag,
  )
}
