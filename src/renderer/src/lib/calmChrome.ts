// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Decorative glow is a desktop treatment. Mini keeps the same tiles, the same
 * accent fill and the same control sizes, and the keyboard ring stays the
 * global `:focus-visible` outline — not a coloured halo.
 */

/** Header mark beside an `h1`. `shrink` is the Mini list pages, which wrap. */
export function headerMarkClass(mini: boolean, shrink = false): string {
  const size = mini ? 'h-14 w-14' : 'h-11 w-11'
  const shrinkCls = shrink ? ' shrink-0' : ''
  const glow = mini ? '' : ' ring-glow'
  return `flex ${size}${shrinkCls} items-center justify-center rounded-2xl accent-grad${glow}`
}

/** Primary button fill. The mint drop-shadow is desktop-only. */
export function primaryButtonClass(mini: boolean): string {
  return mini
    ? 'accent-grad text-white'
    : 'accent-grad text-white shadow-[0_10px_30px_-10px_#34d399cc]'
}
