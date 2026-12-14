// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * Which bearer talks to Brain.
 *
 * Two fields, on purpose:
 *
 *   `replicaToken`   admin. Written when a paste is confirmed by GET /admin/tokens
 *                    (200). Never returned to the renderer, never written into
 *                    MCP client configs.
 *   `connectToken`   the field. After that paste it is the minted agent token,
 *                    which is what MCP configs and agent probes must send.
 *                    `connectIsAgent` records that this field is an agent token.
 *                    Older files omit the flag: a lone connectToken may still
 *                    be an admin paste that was never adopted.
 *
 * Bulk `/sync` writes and every `/admin/*` route require an admin token on a
 * vault this server owns. An agent token there is `write_needs_admin` or 403.
 * That is not a bug in the role check: `/sync` can replace the vault surface
 * (skills, prompts, USER.md), which is not the scoped note write MCP already
 * allows an agent (`save_conversation`, `checkpoint_session`). Mini therefore
 * sends `replicaToken` for those routes, and does not fall back to a field
 * it knows is an agent token.
 */

export interface BrainTokens {
  connectToken?: string
  replicaToken?: string
  /** True once the field is known to be an agent token, not an admin paste. */
  connectIsAgent?: boolean
  /**
   * True when `replicaToken` is a scoped Mini credential, not a full admin
   * token. Old servers never set this: the replica field stays the admin paste.
   */
  replicaIsScoped?: boolean
}

/**
 * What the caller is about to do. The server requirement is fixed per use;
 * the field we read follows from that, not from whichever token was handy.
 *
 *   mcp          any valid token is enough; the agent token is the one that
 *                belongs in client configs. `/mcp`, `/mcp/activity`, `/mcp/clients`.
 *   health       `/healthz`. Any bearer unlocks the detailed body. Prefer the
 *                agent token so the admin secret is not on a one-minute poll.
 *   admin        `/admin/*` — skills, prompts, behaviour, minting tokens,
 *                GET /admin/tokens. Admin role, 401/403 otherwise.
 *   vault-write  `/sync` plan, file, reindex (and Mini ingest, which is that
 *                protocol). Admin role when this server owns the vault.
 */
export type TokenUse = 'mcp' | 'health' | 'admin' | 'vault-write'

function trim(value: string | undefined): string | undefined {
  const t = value?.trim()
  return t ? t : undefined
}

/** Agent operations. The field wins; a stored admin token is only a fallback. */
export function serverToken(s: BrainTokens, explicit?: string): string | undefined {
  return trim(s.connectToken) || trim(s.replicaToken) || trim(explicit)
}

/**
 * Admin operations.
 *
 * The stored admin token wins over the field. When the field is a known
 * agent token and nothing admin is stored, return nothing — sending the
 * agent token is what surfaces as `write_needs_admin`. When the field has
 * not been classified, it may itself be the admin paste (adopt has not run);
 * that remains the fallback.
 */
export function adminToken(s: BrainTokens, explicit?: string): string | undefined {
  const replica = trim(s.replicaToken)
  if (replica) return replica
  if (s.connectIsAgent) return undefined
  return trim(s.connectToken) || trim(explicit)
}

/** The bearer for one use. Call sites name the use; they do not pick a field. */
export function tokenFor(use: TokenUse, s: BrainTokens, explicit?: string): string | undefined {
  if (use === 'mcp' || use === 'health') return serverToken(s, explicit)
  return adminToken(s, explicit)
}

export interface AdoptInput {
  pasted: string
  role: 'admin' | 'not-admin' | 'scoped' | 'unreachable'
  /** Set when minting an agent token from the pasted admin token succeeded. */
  mintedAgent?: string
  /**
   * Set when the server understands scopes and minting Mini's exact set
   * succeeded. The paste (a full admin token) is not stored.
   */
  mintedScoped?: string
}

/**
 * What adopt writes. A partial settings patch: keys that are absent are left
 * alone, which is how an agent paste does not wipe a stored admin token.
 *
 * Admin paste, mint succeeded: replica holds the admin token, the field
 * becomes the new agent token.
 * Admin paste, mint failed: replica still holds the admin token; the field
 * is left as the paste (the caller must not write that into agent configs).
 * Anything else that reached the server: the field is that token and is
 * marked as an agent token. replicaToken is not in the patch.
 */
export function adoptSettingsPatch(input: AdoptInput): Partial<BrainTokens> | null {
  const pasted = input.pasted.trim()
  if (!pasted || input.role === 'unreachable') return null
  if (input.role === 'scoped') {
    // Already the least-privilege credential. Do not copy it into the field
    // that agent configs are built from, and do not wipe a connect token.
    return { replicaToken: pasted, replicaIsScoped: true }
  }
  if (input.role === 'admin') {
    const minted = input.mintedAgent?.trim()
    const scoped = input.mintedScoped?.trim()
    if (scoped) {
      return {
        replicaToken: scoped,
        replicaIsScoped: true,
        ...(minted ? { connectToken: minted, connectIsAgent: true } : { connectIsAgent: false }),
      }
    }
    if (minted) {
      return { replicaToken: pasted, connectToken: minted, connectIsAgent: true, replicaIsScoped: false }
    }
    return { replicaToken: pasted, connectIsAgent: false, replicaIsScoped: false }
  }
  return { connectToken: pasted, connectIsAgent: true }
}
