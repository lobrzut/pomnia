import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * The release scripts themselves, which nothing was testing.
 *
 * `scripts/lib/release-assets.ts` has had tests since it was extracted, and
 * they pass whatever the scripts around it do — reverting all three of
 * attach-linux-release, attach-win-release and publish-release to their
 * pre-hardening state leaves that suite green at 11/11. The library was
 * guarded; the callers were not.
 *
 * That gap is not theoretical. `promote-release.mjs` shipped calling its own
 * completeness gate through `npx`, which on Windows is a `.cmd` shim and not
 * an executable: `execFileSync` threw ENOENT, the catch reported a complete
 * release as incomplete, and the gate never ran once. It was found by
 * publishing a release, not by a test. Auditing the fixes afterwards turned up
 * two more copies of the same call in the two scripts above.
 *
 * So this file asserts the properties that would have caught it, about the
 * scripts as text — no spawning, no network, nothing that needs a release to
 * exist.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const scriptsDir = join(root, 'scripts')

const releaseScripts = readdirSync(scriptsDir)
  .filter((f) => /^(attach-.*|publish-release|promote-release|check-release-complete)\.mjs$/.test(f))
  .map((f) => ({ name: f, text: readFileSync(join(scriptsDir, f), 'utf8') }))

describe('release scripts', () => {
  it('finds the scripts it is meant to be guarding', () => {
    // A rename would otherwise turn this whole file into a silent no-op.
    const names = releaseScripts.map((s) => s.name)
    expect(names).toContain('publish-release.mjs')
    expect(names).toContain('promote-release.mjs')
    expect(names).toContain('check-release-complete.mjs')
    expect(names.length).toBeGreaterThanOrEqual(4)
  })

  it.each(releaseScripts.map((s) => s.name))(
    '%s never shells out through npx or npm',
    (name) => {
      const { text } = releaseScripts.find((s) => s.name === name)!
      // Strip comments so the explanation of this very bug does not trip it.
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

      expect(code).not.toMatch(/execFileSync\(\s*['"`]npx['"`]/)
      expect(code).not.toMatch(/execFileSync\(\s*['"`]npm['"`]/)
      expect(code).not.toMatch(/spawnSync\(\s*['"`]npx['"`]/)
    }
  )

  it('runs sibling scripts through this same Node, so the child actually starts', () => {
    for (const { name, text } of releaseScripts) {
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      // Only scripts that delegate to another script are in scope here.
      if (!/scripts['"`]?,\s*['"`](check-release-complete|promote-release)\.mjs/.test(code)) continue
      expect(code, `${name} must invoke the child with process.execPath`).toMatch(
        /execFileSync\(\s*\n?\s*process\.execPath/
      )
    }
  })

  it('keeps the draft-first rule: nothing undrafts without the completeness check', () => {
    const promote = releaseScripts.find((s) => s.name === 'promote-release.mjs')!.text
    const undraftAt = promote.indexOf('--draft=false')
    const checkAt = promote.indexOf('check-release-complete')

    expect(undraftAt, 'promote-release must be the script that undrafts').toBeGreaterThan(-1)
    expect(checkAt, 'and it must run the completeness check').toBeGreaterThan(-1)
    expect(checkAt, 'the check has to come before the undraft, not after').toBeLessThan(undraftAt)
  })

  it('packs Mini on the release:win version without a second bump', () => {
    const win = readFileSync(join(scriptsDir, 'release-win.mjs'), 'utf8')
    const mini = readFileSync(join(scriptsDir, 'release-mini.mjs'), 'utf8')
    const miniCode = mini.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

    expect(win).toContain('npm run release:mini -- --pack-only')
    expect(miniCode).not.toMatch(/npm version/)
    expect(miniCode).not.toMatch(/pack:mini:portable/)
    expect(miniCode).not.toMatch(/\bpack:win\b/)
    expect(miniCode).not.toMatch(/\bbuild:win\b/)
    expect(mini).toContain('pack:mini:zip')
    expect(mini).toContain('build:mini:bundle')
    expect(mini).toContain("process.platform !== 'win32'")

    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    expect(pkg.scripts['build:mini:bundle']).toBe('electron-vite build --mode mini')
    expect(pkg.scripts['release:mini']).toBe('tsx scripts/release-mini.mjs')
    expect(pkg.scripts['attach:mini-release']).toBe('tsx scripts/attach-mini-release.mjs')
  })

  it('never lets electron-builder auto-publish a desktop pack', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts['build:win']).toContain('electron-builder --win --publish never')
    expect(pkg.scripts['pack:mac']).toContain('--publish never')
    expect(pkg.scripts['build:linux']).toContain('--publish never')
    const win = readFileSync(join(root, '.github/workflows/release-win.yml'), 'utf8')
    expect(win).toContain('GH_TOKEN: \'\'')
    expect(win).toContain('npm run build:win')
  })

  it('audits draft releases by listing tag_name, not gh release view', () => {
    const check = readFileSync(join(scriptsDir, 'check-release-complete.mjs'), 'utf8')
    const code = check.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(code).toContain('findReleaseByTagName')
    expect(code).toContain('/releases?per_page=100')
    expect(code).not.toMatch(/gh release view/)
    const linux = readFileSync(join(root, '.github/workflows/release-linux.yml'), 'utf8')
    const verifyAt = linux.indexOf('verify-release-complete:')
    expect(verifyAt).toBeGreaterThan(-1)
    expect(linux.slice(verifyAt)).toMatch(/permissions:\s*\n\s*contents:\s*write/)
  })

  it('lets pack-brain-core own the release tarball so build-linux cannot clobber it', () => {
    const linux = readFileSync(join(root, '.github/workflows/release-linux.yml'), 'utf8')
    const packAt = linux.indexOf('pack-brain-core:')
    const buildAt = linux.indexOf('build-linux:')
    expect(packAt).toBeGreaterThan(-1)
    expect(buildAt).toBeGreaterThan(packAt)
    const packJob = linux.slice(packAt, buildAt)
    const buildJob = linux.slice(buildAt)
    expect(packJob).toContain('gh release upload "$TAG" "${ASSETS[@]}" --clobber')
    expect(packJob).toContain('release/*.tar.gz')
    expect(buildJob).toContain('keeping $(basename "$f") already on $TAG from pack-brain-core')
    expect(buildJob).not.toMatch(/ASSETS=\(release\/\*\.AppImage release\/\*\.deb release\/\*\.tar\.gz/)
  })

  it('writes release notes as a UTF-8 file', () => {
    const publish = releaseScripts.find((s) => s.name === 'publish-release.mjs')!.text
    const code = publish.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(code).toContain('--notes-file')
    expect(code).not.toMatch(/['"]--notes['"]/)
    const notes = readFileSync(join(root, 'scripts', 'lib', 'release-notes.ts'), 'utf8')
    expect(notes).toContain("'--notes-file'")
    expect(notes).not.toContain("'--notes'")
  })

  it('requires Linux Mini on the manual attach path before any upload', () => {
    const attach = readFileSync(join(scriptsDir, 'attach-linux-release.mjs'), 'utf8')
    const code = attach.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const collectAt = code.indexOf('collectMiniLinuxAssets')
    const guardAt = code.indexOf('!miniLinux.ok')
    const uploadAt = code.indexOf("['release', 'upload'")
    expect(collectAt, 'attach-linux-release must collect the Linux Mini AppImage').toBeGreaterThan(-1)
    expect(guardAt, 'a failed Mini collect must refuse the upload').toBeGreaterThan(collectAt)
    expect(uploadAt, 'the refusal has to come before gh release upload').toBeGreaterThan(guardAt)
    expect(code).toContain('...miniLinux.assets')
  })

  it('asserts the Mini bundle before Linux packaging and shares that check with Windows', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    const linux = pkg.scripts['build:mini:linux']
    const bundleAt = linux.indexOf('build:mini:bundle')
    const assertAt = linux.indexOf('assert:mini-bundle')
    const packAt = linux.indexOf('pack:mini:linux')
    expect(bundleAt).toBeGreaterThan(-1)
    expect(assertAt, 'Linux Mini must run assertMiniBundle after the bundle exists').toBeGreaterThan(bundleAt)
    expect(packAt, 'the assert has to run before pack:mini:linux').toBeGreaterThan(assertAt)
    expect(pkg.scripts['assert:mini-bundle']).toBe('tsx scripts/assert-mini-bundle.mjs')

    const mini = readFileSync(join(scriptsDir, 'release-mini.mjs'), 'utf8')
    expect(mini).toContain("from './lib/assertMiniBundle.ts'")
    expect(mini).not.toMatch(/function assertMiniBundle/)
    const callAt = mini.indexOf('assertMiniBundle(root)')
    const packZip = mini.indexOf('pack:mini:zip')
    expect(callAt).toBeGreaterThan(-1)
    expect(callAt).toBeLessThan(packZip)
  })

  it('runs the Mini Linux AppImage workflow for Mini changes, not the old setup branch', () => {
    const yml = readFileSync(join(root, '.github/workflows/mini-linux-appimage.yml'), 'utf8')
    expect(yml).not.toContain('cursor/cloud-agent-setup-prompt-de54')
    expect(yml).toMatch(/^ {2}workflow_dispatch:/m)
    expect(yml).toMatch(/^ {2}pull_request:/m)
    expect(yml).toMatch(/^ {2}push:/m)
    expect(yml).toContain('electron-builder.mini-linux.yml')
    expect(yml).toContain('paths:')
  })

  it('never forces a push or rewrites a tag', () => {
    for (const { name, text } of releaseScripts) {
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code, `${name}`).not.toMatch(/--force\b/)
      expect(code, `${name}`).not.toMatch(/push\b.*\s-f\b/)
    }
  })

  it('uploads each Windows GitHub asset name once and keeps an Actions artifact', () => {
    const win = readFileSync(join(root, '.github/workflows/release-win.yml'), 'utf8')
    const attachAt = win.indexOf('Attach to GitHub Release (tag pushes)')
    expect(attachAt).toBeGreaterThan(-1)
    const attach = win.slice(attachAt)
    // collectMiniAssets writes release/mini/PomniaMini-win-x64.zip beside the
    // versioned zip. A PomniaMini-*.zip glob plus the sealed copy in release/
    // hands gh the same basename twice; GitHub answers 422 even with --clobber.
    expect(attach).not.toMatch(/release\/mini\/PomniaMini-\*\.zip/)
    expect(attach).toContain('release/mini/PomniaMini-${VERSION}.zip')
    expect(attach).toContain('declare -A seen_asset')
    expect(attach).toContain('skipping duplicate GitHub asset name')
    expect(win).toContain('actions/upload-artifact@v4')
    expect(win).toContain('name: pomnia-windows')
    expect(win).toContain('if-no-files-found: error')
  })

  it('builds macOS arm64 on an explicit Apple Silicon label, not macos-latest', () => {
    const mac = readFileSync(join(root, '.github/workflows/release-mac.yml'), 'utf8')
    expect(mac).toContain('runner: macos-15-intel')
    expect(mac).toMatch(/arch: arm64[\s\S]*?runner: macos-15\n|runner: macos-15\n[\s\S]*?arch: arm64/)
    expect(mac).not.toMatch(/runner:\s*macos-latest/)
    expect(mac).not.toMatch(/^concurrency:/m)
    expect(mac).not.toMatch(/timeout-minutes:/)
    expect(mac).toContain('publish-mac-manifest:')
    expect(mac).toContain('needs: build-mac')
  })

  it('creates tag releases as drafts and never auto-promotes them', () => {
    const workflows = [
      '.github/workflows/release-linux.yml',
      '.github/workflows/release-mac.yml',
      '.github/workflows/release-win.yml',
    ]
    for (const rel of workflows) {
      const yml = readFileSync(join(root, rel), 'utf8')
      expect(yml, `${rel} must create a draft`).toMatch(/--draft/)
      expect(yml, `${rel} must not run promote-release from CI`).not.toMatch(
        /scripts\/promote-release\.mjs/,
      )
      expect(yml, `${rel} must not publish over latest`).not.toMatch(/--draft=false/)
    }
  })
})
