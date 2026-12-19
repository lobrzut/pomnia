# Pomnia Mini — agent token and admin token

Mini talks to a Brain server you already run. It does not embed one, and it does not keep a vault. Two bearers, two jobs:

| Field | Where it lives | What it is | Where it is sent |
|---|---|---|---|
| `connectToken` | The Connect field, and MCP client configs | Agent token | `/mcp`, `/mcp/activity`, `/mcp/clients`, `/healthz` |
| `replicaToken` | Main process only. The window is told whether it is set, never the value | Admin token | `/admin/*`, `/sync` writes (ingest and vault sync) |

Pasting an admin token stores it in `replicaToken` after `GET /admin/tokens` returns 200, mints an agent token, and puts that agent token in the field. Pasting an agent token leaves any stored admin token alone and uses the paste for MCP. An agent token on its own is enough for MCP. Skills, Prompts, note upload, server behaviour (handshake, auto-checkpoint) and vault sync stay blocked, with that said on the Connect screen, until an admin token is stored.

The admin token is never written into an agent config. If the token about to be written is an admin token, the sync skips that client.

## What the server actually requires

On a vault this server owns (`state/vault-writer.json`, writable):

| Mini action | Route | Server rule | Token Mini sends |
|---|---|---|---|
| MCP config, activity poll, "who is connected" | `POST /mcp`, `GET /mcp/activity`, `GET /mcp/clients` | Any valid bearer | Agent (`connectToken`) |
| Liveness | `GET /healthz` | Public summary; any bearer for the detailed body | Agent, so the admin secret is not on the poll |
| "Is this an admin token?" | `GET /admin/tokens` | 200 admin, 401/403 otherwise | Admin |
| Skills and prompts | `POST /admin/skills`, `POST /admin/prompts` | Admin | Admin |
| Handshake, auto-checkpoint | `PUT /admin/behaviour` | Admin | Admin |
| Mint another agent token | `POST /admin/tokens` | Admin | Admin |
| Send notes (ingest), vault sync push | `POST /sync/plan`, `POST /sync/file`, `POST /sync/reindex` | Admin, or the client gets `write_needs_admin` | Admin |
| Vault sync pull | `POST /sync/manifest`, `POST /sync/fetch` | Any valid bearer | Admin, because the same call then pushes |
| Archive blobs | `/archive/*` writes | Admin when this server owns the vault | Not used by Mini |

Scoped note writes are already an agent action, through MCP `save_conversation` and `checkpoint_session`. Mini ingest does not use that door. It pushes a directory tree with the replication protocol, and that protocol can replace skills, prompts and `USER.md`. Opening it to every agent token would put that right in the six client configs. So the server stays admin-only there, and Mini sends `replicaToken`.

When `replicaToken` is set it wins, even if the field holds an agent token. When the field is known to be an agent token (`connectIsAgent`) and no admin token is stored, Mini does not send the field to an admin route — that send is the `write_needs_admin` failure. A field that has never been classified can still be an old admin paste, and that remains the fallback.

Do not fix a refused push by raising the Connect token to `--role admin`. That token is the one written into MCP configs.
