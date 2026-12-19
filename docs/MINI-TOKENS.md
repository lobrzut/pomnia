# Pomnia Mini — agent token and scoped token

Mini talks to a Brain server you already run. It does not embed one, and it does not keep a vault. Two bearers, two jobs:

| Field | Where it lives | What it is | Where it is sent |
|---|---|---|---|
| `connectToken` | The Connect field, and MCP client configs | Agent token (`mcp:read`, `notes:write`) | `/mcp`, `/mcp/activity`, `/mcp/clients`, `/healthz` |
| `replicaToken` | Main process only. The window is told whether it is set, never the value | Scoped Mini token on a current server. Full admin token on an older one (`replicaIsScoped` is false) | `/admin/skills`, `/admin/prompts`, `/admin/behaviour`, `/sync` writes |

## Scopes

A token may carry `scopes` and `expiresAt`. Rows written before scopes existed have neither field. The server does not rewrite them: a missing `scopes` field still means the role.

| Role, no `scopes` field | Grant |
|---|---|
| `admin` | every scope |
| `agent` (and a row with no role) | `mcp:read`, `notes:write`, `inbox:write` |

`notes:write` is the MCP write tools an agent already had: `save_conversation`, `checkpoint_session`, `memory`. An explicit `scopes` array replaces the role default. It does not add to it. An unknown scope name is not a grant. A token whose scopes are all unknown, or whose `expiresAt` is past or unparseable, is 401 — the same answer as a token the server has never seen. A known token that lacks the scope for the route is 403 with `missing_scope`. Sync and archive writes on a vault this server owns still use `error: write_needs_admin` as well, so an older client keeps its message.

| Scope | Routes |
|---|---|
| `mcp:read` | `/mcp` (reads, tool listing), `/mcp/activity`, `/mcp/clients`, `/sync/manifest`, `/sync/fetch`, archive reads |
| `notes:write` | MCP `save_conversation`, `checkpoint_session`, `memory` |
| `vault:sync` | `/sync/plan`, `/sync/file`, `/sync/reindex`, archive writes — only when this server owns the vault. A replica still accepts any valid token |
| `skills:write` | `/admin/skills` |
| `prompts:write` | `/admin/prompts` |
| `behaviour:write` | `/admin/behaviour` |
| `tokens:admin` | `/admin/tokens` (list, create, revoke) |
| `inbox:write` | MCP `inbox_append` only. No overwrite, no delete, no accept |
| `inbox:review` | `GET /admin/inbox`, accept into notes or sessions, discard |

Settings, accounts, vault claim, distill and reindex are not a narrower scope. They need a token that holds every scope (a legacy admin token, or an explicit list of all of them).

`GET /mcp/whoami` returns the caller's role, scopes and expiry. `GET /healthz` includes `features.tokenScopes: true`. An older server has neither. `lastUsed` was already updated on use; the panel shows it next to scopes and expiry.

Issuing: `POST /admin/tokens` accepts `scopes` and `expiresAt`. `GET` lists the effective scopes (`implicitScopes` when the file has no field). Revoke is unchanged, and the last token that can still mint (`tokens:admin`, not expired) cannot be revoked. The shell can do the same: `brain-core --add-token mini --role agent --scopes mcp:read,vault:sync --expires 2027-01-01T00:00:00Z`.

## What Mini stores

Pasting an admin token on a server that answers `whoami`:

1. Mint an agent token (role default, no extra scopes) and put it in the field. That is the token written into MCP configs.
2. Mint a second token with exactly `notes:write`, `vault:sync`, `behaviour:write`, `skills:write`, `prompts:write`, `mcp:read`, `inbox:review`. Store that as `replicaToken` and set `replicaIsScoped`. It can review the agent inbox. It cannot append to it, and it cannot mint tokens.
3. Do not keep the pasted admin token.

If the scoped mint fails, the paste stays in `replicaToken` and `replicaIsScoped` is false. That is the same path an older server always takes: `GET /mcp/whoami` is not a scope document, `GET /admin/tokens` returning 200 means the paste is admin, and Mini keeps it.

Pasting an agent token leaves any stored replica token alone and uses the paste for MCP. Pasting a token that is already scoped stores it as `replicaToken` and does not copy it into the field. A scoped token cannot mint further tokens; issuing another agent token means pasting an admin token again.

The agent token is the only secret written into an agent config. A scoped token is refused there the same way an admin token is.

An agent token on its own is enough for MCP. Skills, Prompts, note upload, server behaviour and vault sync stay blocked until `replicaToken` is set.

## What the server actually requires

On a vault this server owns (`state/vault-writer.json`, writable):

| Mini action | Route | Server rule | Token Mini sends |
|---|---|---|---|
| MCP config, activity poll, "who is connected" | `POST /mcp`, `GET /mcp/activity`, `GET /mcp/clients` | `mcp:read` | Agent (`connectToken`) |
| Liveness | `GET /healthz` | Public summary; any bearer for the detailed body. `features.tokenScopes` is public | Agent, so the replica secret is not on the poll |
| "What is this token?" | `GET /mcp/whoami` | Any valid bearer. 404 on an older server | Whichever token is being classified |
| "Is this an admin token?" (older server) | `GET /admin/tokens` | `tokens:admin` — 200 or 403 | The paste, only while classifying |
| Skills and prompts | `POST /admin/skills`, `POST /admin/prompts` | `skills:write`, `prompts:write` | Replica |
| Handshake, auto-checkpoint | `PUT /admin/behaviour` | `behaviour:write` | Replica |
| Mint another agent token | `POST /admin/tokens` | `tokens:admin` | Not the scoped token. Paste an admin token |
| Send notes (ingest), vault sync push | `POST /sync/plan`, `POST /sync/file`, `POST /sync/reindex` | `vault:sync` when this server owns the vault, or `write_needs_admin` | Replica |
| Vault sync pull | `POST /sync/manifest`, `POST /sync/fetch` | `mcp:read` | Replica, because the same call then pushes |
| Archive blobs | `/archive/*` writes | `vault:sync` when this server owns the vault | Not used by Mini |
| Settings, accounts, vault claim | other `/admin/*` | every scope | Not used by Mini |

Scoped note writes are already an agent action, through MCP `save_conversation` and `checkpoint_session`. Mini ingest does not use that door. It pushes a directory tree with the replication protocol, and that protocol can replace skills, prompts and `USER.md`. Opening it to every agent token would put that right in the six client configs. So the server stays admin-only there, and Mini sends `replicaToken`.

When `replicaToken` is set it wins, even if the field holds an agent token. When the field is known to be an agent token (`connectIsAgent`) and no replica token is stored, Mini does not send the field to an admin route — that send is the `write_needs_admin` / `missing_scope` failure. A field that has never been classified can still be an old admin paste, and that remains the fallback.

Do not fix a refused push by raising the Connect token to `--role admin`. That token is the one written into MCP configs. On a current server, paste an admin token once: Mini mints the scoped token and the agent token, and the admin paste is not what it keeps.
