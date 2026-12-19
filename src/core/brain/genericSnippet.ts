// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * One MCP block, for any client, without knowing which client it is.
 *
 * Pomnia carries a spec per agent — Cursor, Claude Code, Antigravity, VS Code,
 * Windsurf, Hermes, Claude Desktop — and every one of them exists to save a
 * paste, not to make the connection work. The endpoint has always been
 * general: one `/mcp` with a Bearer header, which is what MCP is.
 *
 * What actually differs between clients is three small things, and none is
 * about the protocol:
 *
 *   - where the file lives (~/.cursor/mcp.json, %APPDATA%/Code/User/mcp.json …)
 *   - the outer key (`mcpServers` for most, `servers` for VS Code)
 *   - HTTP or stdio (Claude Desktop speaks stdio and reaches HTTP through
 *     mcp-remote, which is where the Windows quoting faults come from)
 *
 * So this module answers the question a per-client list cannot: what do I paste
 * into an agent nobody has written a spec for yet? An agent released tomorrow
 * works with Pomnia today, because it speaks MCP and this is what MCP wants.
 *
 * The variants are ordered by how often they are right, not alphabetically:
 * `http` covers most clients, `serverUrl` the ones that name the field
 * differently, `stdio` only those that cannot speak HTTP at all.
 */

import { committedBrainUrl } from './brainTarget.js'

export type OS = 'win32' | 'darwin' | 'linux'

export interface GenericVariant {
  id: 'http' | 'server-url' | 'stdio'
  /** What to look for in your client's docs to know this is the one. */
  when: string
  /** The value to place under the outer key, as JSON. */
  json: string
}

export interface GenericSnippet {
  /** The endpoint every variant points at. */
  endpoint: string
  /** The key the server map nests under, and the one exception. */
  outerKey: string
  outerKeyNote: string
  /** Server name inside the map. Agents refer to Pomnia by this. */
  serverName: string
  variants: GenericVariant[]
  /** Complete file for a client that has none yet — the common case. */
  fullFileJson: string
}

export const MCP_SERVER_NAME = 'pomnia'
const AUTH_ENV = 'AUTH_HEADER'

/**
 * `http://host:7865` → `http://host:7865/mcp`, and never `/admin/mcp`.
 *
 * An empty or one-character draft is refused here. Callers that run during
 * render have to catch this — producing `Endpoint: /mcp` for a blank field
 * is a command nobody can use, and it used to be copied anyway.
 */
function endpointFrom(brainUrl: string): string {
  const base = committedBrainUrl(brainUrl)
  if (!base) throw new Error('invalid brain URL')
  return `${base}/mcp`
}

function withAuth<T extends Record<string, unknown>>(token: string | undefined, entry: T): T {
  if (!token) return entry
  return { ...entry, headers: { Authorization: `Bearer ${token}` } }
}

export function buildGenericSnippet(
  brainUrl: string,
  token?: string,
  os: OS = 'win32',
): GenericSnippet {
  const endpoint = endpointFrom(brainUrl)
  const j = (v: unknown): string => JSON.stringify({ [MCP_SERVER_NAME]: v }, null, 2)

  // Windows sends the token through an environment variable. `command: "npx"`
  // resolves to a path containing a space, and cmd.exe splits both that and
  // `Authorization: Bearer …` — the server then receives an empty header,
  // answers 401, and mcp-remote dies inside OAuth registration.
  const stdio =
    os === 'win32'
      ? {
          command: 'cmd',
          args: [
            '/c',
            'npx',
            '-y',
            'mcp-remote',
            endpoint,
            '--allow-http',
            ...(token ? ['--header', `Authorization:\${${AUTH_ENV}}`] : []),
          ],
          ...(token ? { env: { [AUTH_ENV]: `Bearer ${token}` } } : {}),
        }
      : {
          command: 'npx',
          args: [
            '-y',
            'mcp-remote',
            endpoint,
            '--allow-http',
            ...(token ? ['--header', `Authorization: Bearer ${token}`] : []),
          ],
        }

  const variants: GenericVariant[] = [
    {
      id: 'http',
      when: 'Your client takes a URL. Most do — start here.',
      json: j(withAuth(token, { type: 'http', url: endpoint })),
    },
    {
      id: 'server-url',
      when: 'Your client names the field `serverUrl` (Antigravity, Windsurf).',
      json: j(withAuth(token, { type: 'streamable-http', serverUrl: endpoint })),
    },
    {
      id: 'stdio',
      when: 'Your client only launches a command (Claude Desktop). Needs Node.',
      json: j(stdio),
    },
  ]

  return {
    endpoint,
    outerKey: 'mcpServers',
    outerKeyNote: 'VS Code calls this key `servers` instead. Everything inside is the same.',
    serverName: MCP_SERVER_NAME,
    variants,
    fullFileJson: JSON.stringify(
      { mcpServers: { [MCP_SERVER_NAME]: withAuth(token, { type: 'http', url: endpoint }) } },
      null,
      2,
    ),
  }
}

/**
 * A prompt the user pastes into an agent.
 *
 * One text, two routes. The agent tries the endpoint from where it runs:
 *
 *   - It answers (401 and 403 count — a refusal is still a reach). It is
 *     local. It edits its own MCP config and proves the call with
 *     `get_user_profile`.
 *   - The attempt dies on the network, but the agent can run a command on
 *     the user's computer. It is a cloud agent. That computer is on the LAN,
 *     so the call goes from there: streamable HTTP JSON-RPC, with the
 *     Authorization header read from a local file straight into the request.
 *   - Neither is possible. Pomnia is unavailable (computer off, or not on
 *     the LAN). Stop. No tunnel, no relay, no publishing the server.
 *
 * The bearer token is never written into this text. The user pastes the
 * prompt into cloud chats, and a chat log is a place screenshots come from.
 * `token` is still accepted so existing callers keep passing the secret they
 * used to embed, and so this function can refuse if that secret ever leaks
 * into the words it returns.
 *
 * Proof matters: 'connected' in a client's UI means a config file was parsed,
 * not that a single call ever succeeded — which is how six clients here sat
 * green while answering 403 to every request.
 */
export function buildAgentSetupPrompt(
  brainUrl: string,
  token?: string,
  os: OS = 'win32',
): string {
  // Shapes only. The header is read from disk; putting it in the paste is
  // how the secret ends up in a cloud transcript.
  //
  // Paths below are the ones the app actually writes. Client files come from
  // snippet.ts `configPath`. Mini forces userData to appData/pomnia-mini
  // (src/main/index.ts). The full app does not: Electron uses package.json
  // `name` (`pomnia`, lower case), which is ~/.config/pomnia, %APPDATA%\pomnia,
  // ~/Library/Application Support/pomnia — not the capitalised productName.
  const g = buildGenericSnippet(brainUrl, undefined, os)
  const lines: string[] = [
    'Connect to my Pomnia memory server. Decide whether you are local or a',
    'cloud agent, then take only the route that fits. The bearer token is not',
    'in this message. Do not ask me to paste it. Do not print it, log it, or',
    'copy it into anything you show me. Read it on my computer and pass it',
    'straight through.',
    '',
    `Server name: ${g.serverName}`,
    `Endpoint:    ${g.endpoint}`,
    '',
    'Where the token lives, on my computer. First file that exists wins.',
    'A `headers.Authorization` value is the full header — it already starts',
    'with "Bearer ". Use it unchanged. `connectToken` is the raw token; send',
    '`Authorization: Bearer ` plus that value. The file does not contain the',
    'word Bearer.',
    '',
    'Full header:',
    '- Cursor, every OS: ~/.cursor/mcp.json',
    '  Windows: %USERPROFILE%\\.cursor\\mcp.json',
    '  mcpServers.pomnia.headers.Authorization',
    '- Claude Code, every OS: ~/.claude.json',
    '  Windows: %USERPROFILE%\\.claude.json',
    '  mcpServers.pomnia.headers.Authorization',
    '- Antigravity: ~/.gemini/antigravity-ide/mcp_config.json',
    '  and ~/.gemini/config/mcp_config.json',
    '  mcpServers.pomnia.headers.Authorization',
    '- VS Code — the key is `servers`, not `mcpServers`:',
    '  Windows: %APPDATA%\\Code\\User\\mcp.json',
    '  macOS: ~/Library/Application Support/Code/User/mcp.json',
    '  Linux: ~/.config/Code/User/mcp.json',
    '  servers.pomnia.headers.Authorization',
    '- Windsurf:',
    '  Windows: %APPDATA%\\Windsurf\\User\\mcp.json',
    '  macOS: ~/Library/Application Support/Windsurf/User/mcp.json',
    '  Linux: ~/.config/Windsurf/User/mcp.json',
    '  mcpServers.pomnia.headers.Authorization',
    '- Hermes, every OS: ~/.hermes/config.yaml',
    '  mcp_servers.pomnia.headers.Authorization',
    '- Claude Desktop keeps it on the stdio entry, not under `headers`:',
    '  Windows: %APPDATA%\\Claude\\claude_desktop_config.json',
    '    mcpServers.pomnia.env.AUTH_HEADER is the full "Bearer ..." value.',
    '  macOS: ~/Library/Application Support/Claude/claude_desktop_config.json',
    '  Linux: ~/.config/Claude/claude_desktop_config.json',
    '  On macOS and Linux the value is the --header argument that starts',
    '  with "Authorization: Bearer ".',
    '',
    'Raw token, field `connectToken`:',
    '- Pomnia Mini app-settings.json',
    '  Windows: %APPDATA%\\pomnia-mini\\app-settings.json',
    '  macOS: ~/Library/Application Support/pomnia-mini/app-settings.json',
    '  Linux: ~/.config/pomnia-mini/app-settings.json',
    '- Pomnia (the full app) app-settings.json',
    '  Windows: %APPDATA%\\pomnia\\app-settings.json',
    '  macOS: ~/Library/Application Support/pomnia/app-settings.json',
    '  Linux: ~/.config/pomnia/app-settings.json',
    '',
    'On Linux, when $XDG_CONFIG_HOME is set, it replaces ~/.config for Mini,',
    'the full app, VS Code, Windsurf, and Claude Desktop. Do not read the',
    'LevelDB localStorage cache (key pomnia.connect.token). app-settings.json',
    'is the copy that wins.',
    '',
    'Decide before you change anything. From where YOU run, try the endpoint',
    '(MCP initialize, or any HTTP request to it).',
    '- If it answers, including HTTP 401 or 403, you are local. A refusal is',
    '  still a reach. Set up MCP, then prove it. Do not take the cloud route.',
    '- If that dies with a network error, a timeout, or a name that does not',
    '  resolve, you are not on the LAN. If you can run a command on my',
    '  computer — the machine I am working on, the one that holds the files',
    '  above — you are a cloud agent. Call Pomnia from that computer.',
    '- If you cannot reach the endpoint and you cannot run a command on my',
    '  computer, say Pomnia is unavailable right now (the computer is off or',
    '  not on the LAN) and stop. Do not expose Pomnia to the internet. No',
    '  tunnel, no port forward, no ngrok, no Cloudflare, no external relay,',
    '  no VPN, and no change to the address the server binds.',
    '',
    'LOCAL — you can reach the endpoint. Edit your own MCP configuration.',
    'You know where yours lives. The blocks below omit the header on purpose.',
    'Add headers.Authorization from the file you read. Do not echo it.',
    '',
    'Pick the shape your client actually supports:',
    '',
    '1. A URL field (most clients):',
    ...indent(g.variants[0].json),
    '',
    '2. A `serverUrl` field instead (Antigravity, Windsurf):',
    ...indent(g.variants[1].json),
    '',
    '3. Only a command, no HTTP (Claude Desktop) — needs Node:',
    ...indent(g.variants[2].json),
    '',
    `Nest it under "${g.outerKey}". ${g.outerKeyNote}`,
    '',
    'Rules:',
    `- Leave every other server in that file alone. Only add or replace "${g.serverName}".`,
    '- Do not invent a different name; agents and I both refer to it by that one.',
  ]
  if (os === 'win32') {
    lines.push(
      '- On Windows, if you use shape 3: run through `cmd /c npx`, not `npx` —',
      "  the resolved path contains a space and fails as 'C:\\Program' is not",
      '  recognized.',
      '- Put the header value you read into an environment variable and',
      '  reference it as "Authorization:${AUTH_HEADER}". cmd.exe splits the',
      '  literal form on its own space, the server then receives an empty',
      '  header, answers 401, and mcp-remote dies inside OAuth registration',
      '  naming none of that. Do not write that value into this chat.',
    )
  }
  lines.push(
    '',
    'Then prove it, do not assume it:',
    '- Reload or restart yourself so the new configuration is read.',
    '- Call the `get_user_profile` tool and show me the first line of what comes back.',
    '- If it fails, tell me the HTTP status. 401 means the token; 403 usually means',
    '  the URL kept an /admin in it; nothing at all means the endpoint is wrong.',
    '',
    'Do not report success because the file was written. A configuration that parses',
    'and never answers is the failure this is meant to avoid.',
    '',
    'CLOUD — you cannot open the endpoint yourself, but you can run a command',
    'on my computer. Run it there, not on a cloud VM. Send streamable HTTP',
    'JSON-RPC to the endpoint. The server is stateless: one POST per call, no',
    'session id. The answer is often SSE; the JSON is the line that starts',
    'with "data:".',
    '',
    'Every POST carries:',
    '- Content-Type: application/json',
    '- Accept: application/json, text/event-stream',
    '- Authorization: the value you read, unchanged when it already starts',
    '  with "Bearer "; "Bearer " plus connectToken when that is all you found.',
    '',
    'First, initialize:',
    '    {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"pomnia-cloud","version":"0"}}}',
    '',
    'Then prove it with get_user_profile (a read):',
    '    {"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_user_profile","arguments":{}}}',
    '',
    'Show me the first line of that tool\'s text. If it fails, tell me the',
    'HTTP status and nothing else. 401 means the header you read; 403 usually',
    'means the URL kept an /admin in it.',
    '',
    'Run this on my computer. It reads the header straight into the request',
    'and prints only that first line. On Windows, if python3 is not on PATH,',
    'use py -3 with the same script. Do not add an echo of the header.',
    '',
    ...cloudProbeScript(g.endpoint).split('\n'),
    '',
    'You are a cloud agent toward this server. Any Pomnia write needs my',
    'explicit yes in this chat before you call it: save_conversation,',
    'checkpoint_session, memory, and anything else that stores or deletes.',
    'get_user_profile is the proof. Do not write first.',
    '',
    'Do not add Pomnia to a cloud-side MCP config aimed at this address. That',
    'config cannot reach a LAN-only server, and it would put the token where',
    'this chat can see it.',
  )

  const text = lines.join('\n')
  const secret = token?.trim()
  if (secret && text.includes(secret)) {
    throw new Error('buildAgentSetupPrompt refused to embed the bearer token')
  }
  return text
}

/**
 * Streamable HTTP probe that runs on the user's computer.
 *
 * The Authorization value is loaded from the local files and placed on the
 * request. The script prints the first line of `get_user_profile` and does
 * not print the header. The endpoint is the only thing interpolated.
 */
function cloudProbeScript(endpoint: string): string {
  const ep = JSON.stringify(endpoint)
  return [
    "python3 - <<'PY'",
    'import json, os, urllib.error, urllib.request',
    'from pathlib import Path',
    '',
    `endpoint = ${ep}`,
    'home = Path.home()',
    'appdata = Path(os.environ.get("APPDATA", str(home / "AppData" / "Roaming")))',
    'xdg = Path(os.environ.get("XDG_CONFIG_HOME", str(home / ".config")))',
    'support = home / "Library" / "Application Support"',
    '',
    'def load_json(path):',
    '    try:',
    '        return json.loads(Path(path).read_text(encoding="utf-8"))',
    '    except Exception:',
    '        return None',
    '',
    'def dig(obj, *keys):',
    '    cur = obj',
    '    for key in keys:',
    '        if not isinstance(cur, dict) or key not in cur:',
    '            return None',
    '        cur = cur[key]',
    '    if isinstance(cur, str) and cur.strip():',
    '        return cur.strip()',
    '    return None',
    '',
    'auth = None',
    'header_files = [',
    '    (home / ".cursor" / "mcp.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (home / ".claude.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (home / ".gemini" / "antigravity-ide" / "mcp_config.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (home / ".gemini" / "config" / "mcp_config.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (appdata / "Code" / "User" / "mcp.json", ("servers", "pomnia", "headers", "Authorization")),',
    '    (xdg / "Code" / "User" / "mcp.json", ("servers", "pomnia", "headers", "Authorization")),',
    '    (support / "Code" / "User" / "mcp.json", ("servers", "pomnia", "headers", "Authorization")),',
    '    (appdata / "Windsurf" / "User" / "mcp.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (xdg / "Windsurf" / "User" / "mcp.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (support / "Windsurf" / "User" / "mcp.json", ("mcpServers", "pomnia", "headers", "Authorization")),',
    '    (appdata / "Claude" / "claude_desktop_config.json", ("mcpServers", "pomnia", "env", "AUTH_HEADER")),',
    ']',
    'for path, keys in header_files:',
    '    found = dig(load_json(path), *keys)',
    '    if found:',
    '        auth = found',
    '        break',
    'if not auth:',
    '    for path in (',
    '        appdata / "pomnia-mini" / "app-settings.json",',
    '        xdg / "pomnia-mini" / "app-settings.json",',
    '        support / "pomnia-mini" / "app-settings.json",',
    '        appdata / "pomnia" / "app-settings.json",',
    '        xdg / "pomnia" / "app-settings.json",',
    '        support / "pomnia" / "app-settings.json",',
    '    ):',
    '        raw = dig(load_json(path), "connectToken")',
    '        if raw:',
    '            auth = raw if raw.lower().startswith("bearer ") else "Bearer " + raw',
    '            break',
    'if not auth:',
    '    raise SystemExit("no local Pomnia token file — say so, do not ask for the token in chat")',
    '',
    'def post(payload):',
    '    req = urllib.request.Request(',
    '        endpoint,',
    '        data=json.dumps(payload).encode(),',
    '        headers={',
    '            "Content-Type": "application/json",',
    '            "Accept": "application/json, text/event-stream",',
    '            "Authorization": auth,',
    '        },',
    '        method="POST",',
    '    )',
    '    try:',
    '        with urllib.request.urlopen(req, timeout=20) as res:',
    '            return res.read().decode("utf-8", "replace")',
    '    except urllib.error.HTTPError as err:',
    '        raise SystemExit("HTTP " + str(err.code))',
    '    except urllib.error.URLError:',
    '        raise SystemExit("network error — this machine cannot reach Pomnia")',
    '',
    'def first_text(body):',
    '    data = None',
    '    for line in body.splitlines():',
    '        if line.startswith("data:"):',
    '            raw = line[5:].strip()',
    '            try:',
    '                data = json.loads(raw)',
    '            except Exception:',
    '                return (raw.splitlines() or [""])[0][:400]',
    '            break',
    '    if not isinstance(data, dict):',
    '        lines = [ln for ln in body.splitlines() if ln.strip()]',
    '        return (lines[0] if lines else "")[:400]',
    '    try:',
    '        text = data["result"]["content"][0]["text"]',
    '        return (text.splitlines() or [""])[0][:400]',
    '    except Exception:',
    '        return json.dumps(data)[:400]',
    '',
    'post({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"pomnia-cloud","version":"0"}}})',
    'body = post({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_user_profile","arguments":{}}})',
    'print(first_text(body))',
    'PY',
  ].join('\n')
}

/** Two-space indent for a JSON block inside prose. */
function indent(json: string): string[] {
  return json.split('\n').map((l) => `    ${l}`)
}
