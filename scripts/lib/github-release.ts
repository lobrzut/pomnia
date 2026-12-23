// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Find a GitHub Release by tag, including drafts.
 *
 * `GET /releases/tags/{tag}` 404s drafts: until publish they live at
 * `releases/tag/untagged-…`. `gh release view <tag>` uses that path on some
 * tokens (the Actions GITHUB_TOKEN with contents:read is one), so a draft
 * audit has to list releases and match `tag_name`.
 */

export type GithubReleaseAsset = {
  id: number
  name: string
}

export type GithubRelease = {
  id: number
  tag_name: string
  draft: boolean
  prerelease: boolean
  assets: GithubReleaseAsset[]
}

export function findReleaseByTagName(
  releases: GithubRelease[],
  tag: string,
): GithubRelease | null {
  const want = tag.trim()
  if (!want) return null
  const matches = releases.filter((r) => r.tag_name === want)
  if (matches.length === 0) return null
  // A published release wins if GitHub ever returned both; otherwise the
  // newest listing hit is the draft we still have to audit.
  return matches.find((r) => !r.draft) ?? matches[0]
}

export function normalizeGithubRelease(raw: {
  id?: number
  tag_name?: string
  tagName?: string
  draft?: boolean
  isDraft?: boolean
  prerelease?: boolean
  isPrerelease?: boolean
  assets?: Array<{ id?: number; name?: string }>
}): GithubRelease {
  return {
    id: Number(raw.id ?? 0),
    tag_name: String(raw.tag_name ?? raw.tagName ?? ''),
    draft: Boolean(raw.draft ?? raw.isDraft),
    prerelease: Boolean(raw.prerelease ?? raw.isPrerelease),
    assets: (raw.assets ?? [])
      .filter((a) => a && typeof a.name === 'string')
      .map((a) => ({ id: Number(a.id ?? 0), name: a.name as string })),
  }
}
