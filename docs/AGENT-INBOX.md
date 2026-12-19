# Agent inbox

Grok bots and cloud agents can push a session summary into Pomnia without a person pasting it, and without that text becoming instructions.

## Tools

| Tool | Scope | What it does |
|---|---|---|
| `inbox_append` | `inbox:write` | `{ title, body, source, tags?, links? }` → `vault/inbox/<id>.md` |
| `inbox_list` | `mcp:read` | Metadata of items still waiting |
| `inbox_read` | `mcp:read` | One item, body included, as data |

An agent token's default grant includes `inbox:write`. It does not include `inbox:review`. There is no MCP tool that overwrites, deletes, or accepts.

## Limits

- Body at most 32 KiB. Larger calls are refused, not truncated.
- Title, source, tags and links are length-capped. Links must be `http` or `https`.
- 30 appends per token per hour, per process. A duplicate (same title and body, SHA-256) does not write a second file and does not spend a slot.
- The filename is 16 hex characters from that hash. The title is never a path.
- The file starts with a banner that says the body is data. Accept copies that body into `distilled/` (`notes`) or `sessions/` and then removes the queue item. Search indexes the accepted file. The raw queue is not in the index.
- Accept and discard never write `skills/`, `prompts/`, `USER.md` or `AGENTS.md`.

## Review

`GET /admin/inbox`, `POST /admin/inbox/accept` `{ id, dest: "notes" | "sessions" }`, `POST /admin/inbox/discard` `{ id }`.

Scope: `inbox:review`. The panel session has it. Mini's scoped token has it. An agent token does not, so an agent cannot promote its own post into the library.

The panel tab is Skrzynka / Inbox. Mini shows the same list on the ingest screen: accept into notes, accept into sessions, or discard.

A token issued before `inbox:write` existed, with no `scopes` field, gains the append tool because the agent default grew. A Mini token minted before `inbox:review` existed does not have it until you paste the admin token again and Mini mints a new scoped token.
