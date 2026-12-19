// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  assessReleaseAssets,
  belongsToVersion,
  collectLinuxDesktopAssets,
  collectMiniAssets,
  collectMiniLinuxAssets,
  computeSha256Hex,
  ensureMatchingSha256,
  formatSha256Line,
  miniNotesBlock,
  miniZipFileName,
  parseSha256Line,
  refreshMiniNotes,
  refreshWindowsNotes,
  requiresLinuxMiniAssets,
  validateUpdateManifest,
  versionFromTag,
  windowsNotesBlock,
} from './release-assets.ts'

describe('versionFromTag', () => {
  it('strips leading v', () => {
    expect(versionFromTag('v0.1.82')).toBe('0.1.82')
    expect(versionFromTag('0.1.82')).toBe('0.1.82')
  })
})

describe('belongsToVersion', () => {
  it('matches desktop and brain-core naming', () => {
    expect(belongsToVersion('Pomnia-0.1.82.AppImage', '0.1.82')).toBe(true)
    expect(belongsToVersion('Pomnia-0.1.82.deb', '0.1.82')).toBe(true)
    expect(belongsToVersion('pomnia_0.1.82_amd64.deb', '0.1.82')).toBe(true)
    expect(belongsToVersion('pomnia-brain-core-0.1.82-linux-x64.tar.gz', '0.1.82')).toBe(true)
    expect(belongsToVersion('PomniaMini-0.1.82.zip', '0.1.82')).toBe(true)
    expect(belongsToVersion('Pomnia-0.1.81.AppImage', '0.1.82')).toBe(false)
  })
})

describe('assessReleaseAssets', () => {
  const version = '0.1.82'
  const complete = [
    'Pomnia-0.1.82-setup.exe',
    'Pomnia-0.1.82-setup.exe.blockmap',
    'Pomnia-0.1.82-setup.exe.sha256',
    'latest.yml',
    'Pomnia-0.1.82.AppImage',
    'Pomnia-0.1.82.deb',
    'Pomnia-0.1.82.AppImage.sha256',
    'latest-linux.yml',
    'Pomnia-0.1.82-x64.dmg',
    'Pomnia-0.1.82-arm64.dmg',
    'Pomnia-0.1.82-x64.dmg.sha256',
    'pomnia-brain-core-0.1.82-linux-x64.tar.gz',
    'pomnia-brain-core-0.1.82-linux-x64.tar.gz.sha256',
    'PomniaMini-0.1.82.zip',
    'PomniaMini-0.1.82.zip.sha256',
  ]

  it('passes a full version-matched set', () => {
    const r = assessReleaseAssets(complete, version)
    expect(r.complete).toBe(true)
    expect(r.missing).toEqual([])
  })

  it('refuses green regex on old assets (F10)', () => {
    const stale = [
      'Pomnia-0.1.70-setup.exe',
      'Pomnia-0.1.70-setup.exe.blockmap',
      'Pomnia-0.1.70-setup.exe.sha256',
      'latest.yml',
      'Pomnia-0.1.70.AppImage',
      'Pomnia-0.1.70.deb',
      'Pomnia-0.1.70.AppImage.sha256',
      'latest-linux.yml',
      'Pomnia-0.1.70-x64.dmg',
      'Pomnia-0.1.70-arm64.dmg',
      'Pomnia-0.1.70-x64.dmg.sha256',
      'pomnia-brain-core-0.1.70-linux-x64.tar.gz',
      'pomnia-brain-core-0.1.70-linux-x64.tar.gz.sha256',
    ]
    const r = assessReleaseAssets(stale, version)
    expect(r.complete).toBe(false)
    expect(r.missing).toContain('Windows installer')
    expect(r.missing).toContain('brain-core tarball')
    expect(r.missing).toContain('Linux AppImage')
    expect(r.missing).toContain('Pomnia Mini zip')
  })

  it('does not treat the portable exe or a -portable.zip as the Mini download', () => {
    const withoutMini = complete.filter((n) => !n.startsWith('PomniaMini-'))
    const r = assessReleaseAssets(
      [...withoutMini, 'PomniaMini-0.1.82-portable.exe', 'PomniaMini-0.1.82-portable.zip'],
      version,
    )
    expect(r.complete).toBe(false)
    expect(r.missing).toContain('Pomnia Mini zip')
    expect(r.missing).toContain('Pomnia Mini SHA-256')
  })

  it('names missing Linux server assets like public v0.1.82', () => {
    const r = assessReleaseAssets(
      complete.filter(
        (n) =>
          n.includes('setup') ||
          n === 'latest.yml' ||
          n.includes('.dmg'),
      ),
      version,
    )
    expect(r.missing).toEqual(
      expect.arrayContaining([
        'Linux AppImage',
        'Linux deb',
        'Linux latest-linux.yml',
        'brain-core tarball',
        'brain-core SHA-256',
      ]),
    )
  })
})

describe('Linux Mini release completeness (S9)', () => {
  const APPIMAGE = 'PomniaMini-linux-x64.AppImage'
  const SHA = 'PomniaMini-linux-x64.AppImage.sha256'

  function desktopComplete(version: string): string[] {
    return [
      `Pomnia-${version}-setup.exe`,
      `Pomnia-${version}-setup.exe.blockmap`,
      `Pomnia-${version}-setup.exe.sha256`,
      'latest.yml',
      `Pomnia-${version}.AppImage`,
      `Pomnia-${version}.deb`,
      `Pomnia-${version}.AppImage.sha256`,
      'latest-linux.yml',
      `Pomnia-${version}-x64.dmg`,
      `Pomnia-${version}-arm64.dmg`,
      `Pomnia-${version}-x64.dmg.sha256`,
      `pomnia-brain-core-${version}-linux-x64.tar.gz`,
      `pomnia-brain-core-${version}-linux-x64.tar.gz.sha256`,
      `PomniaMini-${version}.zip`,
      `PomniaMini-${version}.zip.sha256`,
    ]
  }

  function oneCommitAssets(version: string): string[] {
    return [
      'PomniaMini-win-x64.zip',
      'PomniaMini-win-x64.zip.sha256',
      'latest-mac.yml',
      `pomnia-${version}.commit`,
    ]
  }

  it('passes a complete release that includes the Linux Mini AppImage and SHA-256', () => {
    const version = '0.1.92'
    const r = assessReleaseAssets([...desktopComplete(version), ...oneCommitAssets(version), APPIMAGE, SHA], version)
    expect(r.complete).toBe(true)
    expect(r.missing).toEqual([])
    expect(r.rows.find((row) => row.id === 'mini-linux-appimage')?.hit).toBe(APPIMAGE)
    expect(r.rows.find((row) => row.id === 'mini-linux-sha')?.hit).toBe(SHA)
  })

  it('blocks promotion when PomniaMini-linux-x64.AppImage is missing', () => {
    const version = '0.1.92'
    const r = assessReleaseAssets([...desktopComplete(version), ...oneCommitAssets(version), SHA], version)
    expect(r.complete).toBe(false)
    expect(r.missing).toContain('Linux Mini AppImage')
    expect(r.missing).not.toContain('Linux Mini SHA-256')
  })

  it('blocks promotion when PomniaMini-linux-x64.AppImage.sha256 is missing', () => {
    const version = '0.1.92'
    const r = assessReleaseAssets([...desktopComplete(version), ...oneCommitAssets(version), APPIMAGE], version)
    expect(r.complete).toBe(false)
    expect(r.missing).toContain('Linux Mini SHA-256')
    expect(r.missing).not.toContain('Linux Mini AppImage')
  })

  it('keeps v0.1.91 complete without Linux Mini assets', () => {
    const r = assessReleaseAssets(desktopComplete('0.1.91'), '0.1.91')
    expect(r.complete).toBe(true)
    expect(r.missing).toEqual([])
    expect(r.rows.map((row) => row.id)).not.toContain('mini-linux-appimage')
    expect(r.rows.map((row) => row.id)).not.toContain('mini-linux-sha')
    expect(requiresLinuxMiniAssets('0.1.91')).toBe(false)
    expect(requiresLinuxMiniAssets('0.1.90')).toBe(false)
    expect(requiresLinuxMiniAssets('0.1.82')).toBe(false)
    expect(requiresLinuxMiniAssets('0.1.92')).toBe(true)
    expect(requiresLinuxMiniAssets('0.1.100')).toBe(true)
    expect(requiresLinuxMiniAssets('0.2.0')).toBe(true)
  })

  it('still accepts v0.1.91 when the Linux Mini files happen to be attached', () => {
    const r = assessReleaseAssets([...desktopComplete('0.1.91'), APPIMAGE, SHA], '0.1.91')
    expect(r.complete).toBe(true)
  })

  it('does not let the Linux Mini checksum satisfy the desktop Linux SHA-256 class', () => {
    const version = '0.1.92'
    const withoutDesktopSha = desktopComplete(version).filter((n) => n !== `Pomnia-${version}.AppImage.sha256`)
    const r = assessReleaseAssets([...withoutDesktopSha, ...oneCommitAssets(version), APPIMAGE, SHA], version)
    expect(r.missing).toContain('Linux SHA-256')
    expect(r.missing).not.toContain('Linux Mini SHA-256')
    expect(r.complete).toBe(false)
  })
})

describe('collectMiniLinuxAssets', () => {
  const APPIMAGE = 'PomniaMini-linux-x64.AppImage'

  it('plans the AppImage and writes the SHA-256 sidecar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-mini-linux-'))
    writeFileSync(join(dir, APPIMAGE), 'mini-linux-bytes')
    const r = collectMiniLinuxAssets({ releaseDir: dir, version: '0.1.92' })
    expect(r.ok).toBe(true)
    expect(r.present).toBe(true)
    expect(r.assets.map((p) => p.split(/[/\\]/).pop())).toEqual([
      APPIMAGE,
      `${APPIMAGE}.sha256`,
    ])
    expect(r.plan.map((p) => p.role)).toEqual(['mini-linux-appimage'])
  })

  it('refuses a stale sidecar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-mini-linux-'))
    writeFileSync(join(dir, APPIMAGE), 'mini-linux-bytes')
    writeFileSync(join(dir, `${APPIMAGE}.sha256`), formatSha256Line('B'.repeat(64), APPIMAGE))
    const r = collectMiniLinuxAssets({ releaseDir: dir, version: '0.1.92' })
    expect(r.ok).toBe(false)
    expect(r.present).toBe(true)
    expect(r.errors.join(' ')).toMatch(/SHA-256 mismatch/)
    expect(r.assets).toEqual([])
  })

  it('blocks a release after 0.1.91 that has no Linux Mini AppImage', () => {
    const r = collectMiniLinuxAssets({
      releaseDir: join(tmpdir(), 'pomnia-mini-linux-missing'),
      version: '0.1.92',
    })
    expect(r.ok).toBe(false)
    expect(r.present).toBe(false)
    expect(r.errors.join(' ')).toMatch(/PomniaMini-linux-x64\.AppImage/)
  })

  it('leaves v0.1.91 attachable when Linux Mini was not built', () => {
    const r = collectMiniLinuxAssets({
      releaseDir: join(tmpdir(), 'pomnia-mini-linux-old-missing'),
      version: '0.1.91',
    })
    expect(r.ok).toBe(true)
    expect(r.present).toBe(false)
    expect(r.assets).toEqual([])
  })

  it('still uploads the files when an older tag has them on disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-mini-linux-old-'))
    writeFileSync(join(dir, APPIMAGE), 'mini-linux-bytes')
    const r = collectMiniLinuxAssets({ releaseDir: dir, version: '0.1.91' })
    expect(r.ok).toBe(true)
    expect(r.present).toBe(true)
    expect(r.assets.some((p) => p.endsWith(APPIMAGE))).toBe(true)
    expect(r.assets.some((p) => p.endsWith(`${APPIMAGE}.sha256`))).toBe(true)
  })
})

describe('SHA-256 sidecars', () => {
  it('writes lowercase hex and accepts an uppercase sidecar', () => {
    const hex = 'A'.repeat(64)
    expect(formatSha256Line(hex, 'a.bin')).toBe(`${'a'.repeat(64)}  a.bin\n`)
    expect(parseSha256Line(formatSha256Line(hex, 'a.bin'))).toEqual({
      hex: 'a'.repeat(64),
      fileName: 'a.bin',
    })
    expect(parseSha256Line(`${hex}  a.bin\n`)?.hex).toBe('a'.repeat(64))
  })

  it('refuses a stale sidecar next to a swapped binary (F18)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-rel-'))
    const file = join(dir, 'Pomnia-0.1.82.AppImage')
    writeFileSync(file, 'new-bytes')
    const real = computeSha256Hex('new-bytes')
    const stale = createHash('sha256').update('old-bytes').digest('hex').toUpperCase()
    writeFileSync(`${file}.sha256`, formatSha256Line(stale, 'Pomnia-0.1.82.AppImage'))
    const r = ensureMatchingSha256({ filePath: file })
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/SHA-256 mismatch/)
    expect(r.hex).toBe(real)
  })
})

describe('validateUpdateManifest', () => {
  it('requires version and artifact name', () => {
    expect(validateUpdateManifest('version: 0.1.82\npath: Pomnia-0.1.82.AppImage\n', {
      version: '0.1.82',
      mustInclude: ['Pomnia-0.1.82.AppImage'],
    }).ok).toBe(true)
    expect(validateUpdateManifest('version: 0.1.70\npath: Pomnia-0.1.70.AppImage\n', {
      version: '0.1.82',
      mustInclude: ['Pomnia-0.1.82.AppImage'],
    }).ok).toBe(false)
  })
})

describe('collectLinuxDesktopAssets', () => {
  function stage(version: string, opts?: { foreign?: boolean; badSha?: boolean; badYml?: boolean }) {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-linux-'))
    const app = `Pomnia-${version}.AppImage`
    const deb = `Pomnia-${version}.deb`
    writeFileSync(join(dir, app), `app-${version}`)
    writeFileSync(join(dir, deb), `deb-${version}`)
    writeFileSync(
      join(dir, 'latest-linux.yml'),
      opts?.badYml
        ? 'version: 0.0.1\npath: other.AppImage\n'
        : `version: ${version}\npath: ${app}\nfiles:\n  - url: ${app}\n`,
    )
    if (opts?.foreign) {
      writeFileSync(join(dir, 'Pomnia-0.1.70.AppImage'), 'old')
    }
    if (opts?.badSha) {
      writeFileSync(join(dir, `${app}.sha256`), formatSha256Line('B'.repeat(64), app))
    }
    return dir
  }

  it('builds a plan for a clean directory', () => {
    const dir = stage('0.1.82')
    const r = collectLinuxDesktopAssets({ releaseDir: dir, version: '0.1.82' })
    expect(r.ok).toBe(true)
    expect(r.assets.some((p) => p.endsWith('.AppImage'))).toBe(true)
    expect(r.assets.some((p) => p.endsWith('latest-linux.yml'))).toBe(true)
    expect(r.plan.map((p) => p.role).sort()).toEqual(['appimage', 'deb', 'manifest'])
  })

  it('refuses mixed versions', () => {
    const dir = stage('0.1.82', { foreign: true })
    const r = collectLinuxDesktopAssets({ releaseDir: dir, version: '0.1.82' })
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/mixed Linux versions/)
  })

  it('refuses stale sha and bad manifest', () => {
    const dir = stage('0.1.82', { badSha: true, badYml: true })
    const r = collectLinuxDesktopAssets({ releaseDir: dir, version: '0.1.82' })
    expect(r.ok).toBe(false)
    expect(r.errors.join('\n')).toMatch(/SHA-256 mismatch/)
    expect(r.errors.join('\n')).toMatch(/latest-linux\.yml/)
  })
})

describe('refreshWindowsNotes', () => {
  const OLD = '3F3C781DBEF1D69B961F788F2B58EE6BD2471428412D7945E0027FE15000D712'
  const NEW = '0E20F2C5A5480B832CF10D0C8C23CEF791B18479ADC78592E110543F50DC44AC'
  const LINUX_SHA = 'A'.repeat(64)
  const staleBody = (sha: string) =>
    `Pomnia 0.1.91\n\n${windowsNotesBlock({ version: '0.1.91', sizeMb: '145.64', commit: '9855d40', sha256: sha })}\n\n` +
    `Pomnia checks for newer releases and tells you — it never installs anything by itself.\n\n` +
    `**Linux** · AppImage/deb (unsigned).\n\n\`\`\`\n${LINUX_SHA}\n\`\`\`\n`

  it('replaces the stale size, commit and hash after a re-attach', () => {
    // The v0.1.91 case: installer re-attached from 68680c9, notes still said 9855d40.
    const out = refreshWindowsNotes(staleBody(OLD), { version: '0.1.91', sizeMb: '145.65', commit: '68680c9', sha256: NEW })
    expect(out).toContain('145.65 MB · built from `68680c9`')
    expect(out).toContain(NEW.toLowerCase())
    expect(out).not.toContain(OLD)
    expect(out).not.toContain('9855d40')
  })

  it('leaves checksums quoted for other platforms alone', () => {
    const out = refreshWindowsNotes(staleBody(OLD), { version: '0.1.91', sizeMb: '145.65', commit: '68680c9', sha256: NEW })
    expect(out).toContain(LINUX_SHA)
    expect(out).toContain('**Linux**')
  })

  it('appends the Windows block when the release was created without one', () => {
    const out = refreshWindowsNotes('Linux-first draft from CI.', { version: '0.1.92', sizeMb: '150.00', commit: 'abc1234', sha256: NEW })
    expect(out.startsWith('Linux-first draft from CI.')).toBe(true)
    expect(out).toContain('**Windows installer** · 150.00 MB · built from `abc1234`')
    expect(out).toContain('Get-FileHash Pomnia-0.1.92-setup.exe')
    expect(out).toContain(NEW.toLowerCase())
  })

  it('is idempotent', () => {
    const opts = { version: '0.1.91', sizeMb: '145.65', commit: '68680c9', sha256: NEW }
    const once = refreshWindowsNotes(staleBody(OLD), opts)
    expect(refreshWindowsNotes(once, opts)).toBe(once)
  })

  it('handles a body GitHub hands back with CRLF line endings', () => {
    const out = refreshWindowsNotes(staleBody(OLD).replace(/\n/g, '\r\n'), { version: '0.1.91', sizeMb: '145.65', commit: '68680c9', sha256: NEW })
    expect(out).toContain(NEW.toLowerCase())
    expect(out).not.toContain(OLD)
  })
})

describe('mini zip naming', () => {
  it('names the download PomniaMini-<version>.zip', () => {
    expect(miniZipFileName('0.1.91')).toBe('PomniaMini-0.1.91.zip')
    expect(() => miniZipFileName('v0.1.91')).toThrow(/0\.1\.91/)
  })
})

describe('collectMiniAssets', () => {
  it('plans the zip and writes a sidecar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-mini-'))
    const name = miniZipFileName('0.1.91')
    writeFileSync(join(dir, name), 'mini-bytes')
    const r = collectMiniAssets({ releaseDir: dir, version: '0.1.91' })
    expect(r.ok).toBe(true)
    expect(r.present).toBe(true)
    expect(r.assets.some((p) => p.endsWith(name))).toBe(true)
    expect(r.assets.some((p) => p.endsWith(`${name}.sha256`))).toBe(true)
    expect(r.sha256).toBe(computeSha256Hex('mini-bytes'))
    expect(r.assets.some((p) => p.endsWith('PomniaMini-win-x64.zip'))).toBe(true)
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('refuses a portable zip in place of the download', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pomnia-mini-'))
    writeFileSync(join(dir, 'PomniaMini-0.1.91-portable.zip'), 'nope')
    const r = collectMiniAssets({ releaseDir: dir, version: '0.1.91' })
    expect(r.ok).toBe(false)
    expect(r.present).toBe(false)
    expect(r.errors.join(' ')).toMatch(/portable/)
  })

  it('is absent when the directory is missing', () => {
    const r = collectMiniAssets({ releaseDir: join(tmpdir(), 'pomnia-mini-missing'), version: '0.1.91' })
    expect(r.ok).toBe(true)
    expect(r.present).toBe(false)
  })
})

describe('refreshMiniNotes', () => {
  const OLD = 'B'.repeat(64)
  const NEW = 'C'.repeat(64)
  const WIN = 'D'.repeat(64)
  const body = (sha: string) =>
    `Pomnia 0.1.91\n\n${windowsNotesBlock({ version: '0.1.91', sizeMb: '145.65', commit: '68680c9', sha256: WIN })}\n\n` +
    `${miniNotesBlock({ version: '0.1.91', sizeMb: '80.00', commit: 'aaaaaaaa', sha256: sha })}\n`

  it('appends the zip instructions when the release has none', () => {
    const out = refreshMiniNotes('Pomnia 0.1.91\n', {
      version: '0.1.91',
      sizeMb: '90.00',
      commit: 'abc1234',
      sha256: NEW,
    })
    expect(out).toContain('Download `PomniaMini-0.1.91.zip`')
    expect(out).toContain('unpack it once')
    expect(out).toContain('not the download')
    expect(out).toContain('Get-FileHash PomniaMini-0.1.91.zip')
    expect(out).toContain(NEW.toLowerCase())
  })

  it('replaces the Mini hash and leaves the installer hash alone', () => {
    const out = refreshMiniNotes(body(OLD), {
      version: '0.1.91',
      sizeMb: '91.25',
      commit: 'bbbbbbb',
      sha256: NEW,
    })
    expect(out).toContain('91.25 MB · built from `bbbbbbb`')
    expect(out).toContain(NEW.toLowerCase())
    expect(out).not.toContain(OLD)
    expect(out).toContain(WIN.toLowerCase())
    expect(out).toContain('**Windows installer**')
  })

  it('is idempotent', () => {
    const opts = { version: '0.1.91', sizeMb: '91.25', commit: 'bbbbbbb', sha256: NEW }
    const once = refreshMiniNotes(body(OLD), opts)
    expect(refreshMiniNotes(once, opts)).toBe(once)
  })
})
