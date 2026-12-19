#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Assert that a release tag (or releases/latest) serves every platform we
 * point people at — with version-bound asset names.
 *
 * One URL has three audiences and no owner:
 *
 *  - the site's "Download for Windows" buttons and the JSON-LD `downloadUrl`
 *  - Pomnia Mini, the Windows zip (`PomniaMini-<version>.zip`, not a portable exe)
 *  - Linux Mini (`PomniaMini-linux-x64.AppImage` and its `.sha256`) for versions
 *    after 0.1.91. v0.1.91 and older stay complete without those two files.
 *  - Linux desktop (AppImage/deb + latest-linux.yml)
 *  - `curl | sh`, which resolves the brain-core tarball off `releases/latest`
 *    (packages/brain-core/deploy/bootstrap.sh)
 *
 * A missing class OR an asset from another version fails the check. Uploading
 * an old tarball only to satisfy a loose regex is not a fix.
 *
 *   node scripts/check-release-complete.mjs             # whatever /latest resolves to
 *   node scripts/check-release-complete.mjs --tag v0.1.82
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { assessReleaseAssets, requiresLinuxMiniAssets, versionFromTag } from './lib/release-assets.ts'
import { unmetManifestClaims } from './lib/update-manifest.ts'

const args = process.argv.slice(2)
const tagIdx = args.indexOf('--tag')
const tagArg = tagIdx >= 0 ? args[tagIdx + 1] : null

function die(msg) {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

let release
try {
  if (tagArg) {
    // `gh release view` works on drafts; the API tags path 404s them.
    const raw = execFileSync('gh', ['release', 'view', tagArg, '--json', 'assets,isDraft,isPrerelease,tagName'], {
      encoding: 'utf8',
    })
    const v = JSON.parse(raw)
    release = {
      tag_name: v.tagName,
      draft: v.isDraft,
      prerelease: v.isPrerelease,
      assets: (v.assets ?? []).map((a) => ({ name: a.name })),
    }
  } else {
    release = JSON.parse(
      execFileSync('gh', ['api', 'repos/lobrzut/pomnia/releases/latest'], { encoding: 'utf8' }),
    )
  }
} catch (e) {
  die(`could not read the release from GitHub — ${e.message}`)
}

const version = versionFromTag(release.tag_name)
const names = (release.assets ?? []).map((a) => a.name)
const assessment = assessReleaseAssets(names, version)

console.log(`release ${release.tag_name}  draft=${release.draft} prerelease=${release.prerelease}`)
console.log(`version ${version}`)
console.log(`assets  ${names.length}`)
console.log('')

for (const row of assessment.rows) {
  if (row.hit) console.log(`  ✓ ${row.label.padEnd(24)} ${row.hit}`)
  else console.error(`  ✗ ${row.label.padEnd(24)} MISSING — ${row.why}`)
}
console.log('')

if (!tagArg && (release.draft || release.prerelease)) {
  die('the GitHub API returned a draft/prerelease as latest — that should be impossible')
}

for (const yml of ['latest.yml', 'latest-linux.yml', 'latest-mac.yml']) {
  if (!names.includes(yml)) continue
  const dir = mkdtempSync(join(tmpdir(), 'pomnia-yml-'))
  try {
    execFileSync('gh', ['release', 'download', release.tag_name, '--pattern', yml, '--dir', dir, '--clobber'], {
      encoding: 'utf8',
    })
    const missing = unmetManifestClaims(readFileSync(join(dir, yml), 'utf8'), names)
    if (missing.length) {
      die(`${yml} names ${missing.join(', ')} but those files are not on the release`)
    }
  } catch (e) {
    die(`could not read ${yml} on ${release.tag_name} — ${e.message}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (!assessment.complete) {
  die(
    `${release.tag_name} is incomplete for ${version}: ${assessment.missing.join(', ')}.\n` +
      '  Every platform must be reachable from one releases/latest, with assets that\n' +
      '  match this version (not leftovers from an older tag). Keep the release as a\n' +
      '  draft until complete, then: npm run promote:release -- --tag ' +
      release.tag_name,
  )
}

const linuxMini = requiresLinuxMiniAssets(version) ? ' Linux Mini,' : ''
console.log(
  `✔ ${release.tag_name} serves Windows, Pomnia Mini,${linuxMini} macOS, Linux desktop and the curl|sh tarball (${version})`,
)
