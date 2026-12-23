// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
import { describe, expect, it } from 'vitest'

import { findReleaseByTagName, normalizeGithubRelease } from './github-release.ts'

const draft = normalizeGithubRelease({
  id: 495292099,
  tag_name: 'v0.2.0',
  draft: true,
  prerelease: false,
  assets: [{ id: 1, name: 'Pomnia-0.2.0.AppImage' }],
})

const published = normalizeGithubRelease({
  id: 394178869,
  tag_name: 'v0.1.91',
  draft: false,
  prerelease: false,
  assets: [{ id: 2, name: 'Pomnia-0.1.91-setup.exe' }],
})

describe('findReleaseByTagName', () => {
  it('finds a draft by tag_name even though the draft URL is untagged', () => {
    const hit = findReleaseByTagName([draft, published], 'v0.2.0')
    expect(hit?.id).toBe(495292099)
    expect(hit?.draft).toBe(true)
    expect(hit?.assets.map((a) => a.name)).toEqual(['Pomnia-0.2.0.AppImage'])
  })

  it('finds a published release by the same tag_name match', () => {
    expect(findReleaseByTagName([draft, published], 'v0.1.91')?.draft).toBe(false)
  })

  it('returns null when no release carries that tag', () => {
    expect(findReleaseByTagName([draft, published], 'v9.9.9')).toBeNull()
  })
})
