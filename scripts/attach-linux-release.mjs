#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Attach Linux desktop artifacts to an existing GitHub Release tag.
 *
 * Target version is derived from --tag (not from whatever sits in release/).
 * Refuses mixed versions, a stale .sha256 sidecar, or a latest-linux.yml that
 * points at another build. Always re-hashes binaries before upload.
 *
 * Also attaches Linux Mini from release/mini/: PomniaMini-linux-x64.AppImage
 * and PomniaMini-linux-x64.AppImage.sha256. Versions after 0.1.91 refuse to
 * upload without those two files. v0.1.91 and older still attach desktop
 * Linux when Mini is absent.
 *
 *   npm run attach:linux-release
 *   npm run attach:linux-release -- --tag v0.1.82
 *   npm run attach:linux-release -- --tag v0.1.82 --dry-run
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { formatReleaseCommit } from './lib/release-guard.ts'
import { rewriteReleaseNotes } from './lib/release-notes.ts'
import { preflightReleaseUpload } from './lib/release-preflight.ts'
import {
  collectBrainCoreAssets,
  collectLinuxDesktopAssets,
  collectMiniLinuxAssets,
  versionFromTag,
} from './lib/release-assets.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const tagIdx = args.indexOf('--tag')
const dryRun = args.includes('--dry-run')
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const tag = tagIdx >= 0 && args[tagIdx + 1] ? args[tagIdx + 1] : `v${pkgVersion}`
const version = versionFromTag(tag)
const releaseDir = join(root, 'release')

function die(msg) {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

function sh(cmd, cmdArgs) {
  return execFileSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8' }).trim()
}

if (tagIdx >= 0 && args[tagIdx + 1] && version !== pkgVersion) {
  console.warn(
    `! tag ${tag} → version ${version}, but package.json is ${pkgVersion} — attaching for the tag version`,
  )
}

if (!existsSync(releaseDir)) die('missing release/ — place AppImage/deb from CI here')

const linux = collectLinuxDesktopAssets({ releaseDir, version, requireManifest: true })
const brain = collectBrainCoreAssets({ releaseDir, version })
// Mini stays under release/mini/. A versionless AppImage in release/ would
// look like a foreign desktop build to collectLinuxDesktopAssets.
const miniLinux = collectMiniLinuxAssets({ releaseDir: join(releaseDir, 'mini'), version })

if (!linux.ok || !brain.ok || !miniLinux.ok) {
  for (const e of [...linux.errors, ...brain.errors, ...miniLinux.errors]) console.error(`✗ ${e}`)
  die('refusing to upload — fix release/ (version, sha256, manifest, Linux Mini) first')
}

const assets = [...linux.assets, ...brain.assets, ...miniLinux.assets]
const plan = [...linux.plan, ...brain.plan, ...miniLinux.plan]

console.log(`tag     ${tag}`)
console.log(`version ${version}`)
console.log(`dry-run ${dryRun}`)
console.log('plan:')
for (const row of plan) {
  const rel = row.path.replace(`${releaseDir}\\`, '').replace(`${releaseDir}/`, '')
  console.log(`  - ${row.role.padEnd(14)} ${rel}${row.note ? `  (${row.note})` : ''}`)
}
console.log(`assets  ${assets.length}`)

if (dryRun) {
  console.log('\n✔ dry-run OK — no upload')
  process.exit(0)
}

const gate = preflightReleaseUpload({ cwd: root, tag, version })
if (!gate.ok) die(gate.error)
const commitFile = join(releaseDir, `pomnia-${version}.commit`)
writeFileSync(commitFile, formatReleaseCommit(gate.head), 'utf8')
assets.push(commitFile)

sh('gh', ['release', 'upload', tag, ...assets, '--clobber'])
console.log(`\n✔ uploaded Linux assets to ${tag}`)
try {
  rewriteReleaseNotes({ cwd: root, tag })
  console.log('✔ release notes list every SHA-256 sidecar, in lowercase')
} catch (e) {
  die(e instanceof Error ? e.message : String(e))
}
console.log(
  `  next: when Windows, Pomnia Mini, macOS and brain-core are all present → npm run promote:release -- --tag ${tag}`,
)
