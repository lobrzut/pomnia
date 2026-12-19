// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Pomnia
/**
 * The panel: the few things you must be able to do to a Pomnia server without
 * opening an SSH session.
 *
 * Small on purpose. The rich views — charts, the knowledge graph, browsing —
 * live in Pomnia Desktop, which drives the same `/admin` API. Rebuilding those
 * here would put a login, sessions and a CSRF surface inside the one process
 * that holds the vault, to duplicate work already done elsewhere.
 *
 * Security shape, and every part of it is deliberate:
 *
 *   session cookie  HttpOnly, so script cannot read it and an XSS anywhere on
 *                   this origin cannot steal the session. SameSite=Strict and
 *                   scoped to /admin. Secure only when the request is treated
 *                   as HTTPS (socket TLS or trusted-proxy X-Forwarded-Proto) —
 *                   setting it on plain HTTP would make the browser drop it.
 *                   Remote plain HTTP is warned in the UI (audit F12); loopback
 *                   HTTP remains an explicit local transport.
 *   csrf token      returned in the login response *body*, never in a cookie,
 *                   echoed in a header on every mutation. SameSite already
 *                   stops the cross-site POST; this also covers the
 *                   same-site-but-untrusted case, and costs one header.
 *   prefs only     session / CSRF never in localStorage or document.cookie
 *                   from script — CSRF lives in a closure for the tab lifetime.
 *                   UI prefs only (theme / language / density) may use
 *                   localStorage; that is chrome, not auth.
 *   inline only     one file, no fetch of anything but this server's own API.
 *                   The CSP the server sends says exactly that, so an edit that
 *                   reaches for a CDN breaks loudly instead of phoning out.
 *
 * One vault, one set of accounts, and no link between them: `vaultRoot` is a
 * property of the process (the systemd unit's --vault-root), not of whoever
 * signed in. Accounts answer "may you in", never "whose memory" — Pomnia is
 * single-user by design, and per-person attribution was considered and
 * deliberately left out while there is one person.
 */

import { DEFAULT_COLOR_SCHEME, type ColorScheme } from '../admin/settings.js'
import {
  BRAND_HEAD_LINKS,
  brandChromeCss,
  brandSkyHtml,
  brandSkyScript,
  brandWordmarkHtml,
  themeScript,
  themeSwitcherHtml,
} from './brandChrome.js'

export function renderAdminPage(
  origin: string,
  opts?: { distillFeature?: boolean; colorScheme?: ColorScheme },
): string {
  const distillFeature = opts?.distillFeature !== false
  // Opens in the saved look rather than flashing mint first. The switcher on
  // this page is the place the setting is made; see themeScript.
  const scheme = opts?.colorScheme ?? DEFAULT_COLOR_SCHEME
  const esc = (s: string): string =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

  return `<!doctype html>
<html lang="pl" data-theme="${scheme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
${BRAND_HEAD_LINKS}
<title>Pomnia · panel</title>
<style>
  ${brandChromeCss()}
  :root {
    --font:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
    --mono:ui-monospace,'Cascadia Mono',Consolas,monospace;
  }
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;font-family:var(--font);color:var(--ink);line-height:1.5;
    background:var(--bg);padding:2rem 1.25rem;display:flex;justify-content:center}
  main{width:100%;max-width:46rem}
  .top{display:flex;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1.5rem}
  .who{margin-left:auto;font-size:.8rem;color:var(--ink-faint);font-family:var(--mono)}
  #plain-http-warn{margin-bottom:1rem}
  #plain-http-warn strong{display:block;margin-bottom:.25rem}
  .card{border:1px solid var(--border);background:var(--panel);backdrop-filter:blur(14px);
    border-radius:20px;padding:1.5rem;margin-bottom:1rem}
  h2{margin:0 0 .35rem;font-size:1rem;font-weight:700}
  .lead{margin:0 0 1.1rem;font-size:.82rem;color:var(--ink-dim)}
  label{display:block;font-size:.78rem;color:var(--ink-faint);margin:.9rem 0 .3rem}
  input,select{width:100%;padding:.6rem .8rem;border-radius:12px;border:1px solid var(--border);
    background:rgba(0,0,0,.22);color:var(--ink);font-family:var(--mono);font-size:.85rem}
  input:focus,select:focus{outline:2px solid color-mix(in srgb,var(--mint) 70%,transparent);outline-offset:1px}
  button{font-family:var(--font);font-size:.83rem;font-weight:600;padding:.55rem 1rem;
    border-radius:12px;border:1px solid var(--border);background:color-mix(in srgb,var(--mint) 14%,transparent);
    color:var(--mint);cursor:pointer}
  button:hover{background:color-mix(in srgb,var(--mint) 22%,transparent)}
  button[disabled]{opacity:.5;cursor:not-allowed}
  button.ghost{background:transparent;color:var(--ink-dim)}
  button.danger{background:rgba(251,113,133,.13);color:var(--rose)}
  .row{display:flex;gap:.6rem;align-items:flex-end;flex-wrap:wrap;margin-top:1rem}
  .row>*{flex:1 1 10rem}
  .row>button{flex:0 0 auto}
  /* One row when possible; logout stays on the tab row (not a lone wrap line). */
  nav{display:flex;gap:.35rem;margin-bottom:1rem;flex-wrap:nowrap;align-items:center;overflow-x:auto;-webkit-overflow-scrolling:touch}
  nav button{background:transparent;color:var(--ink-dim);border-color:transparent;flex:0 0 auto;white-space:nowrap;padding:.45rem .7rem}
  nav button[aria-current="true"]{background:color-mix(in srgb,var(--mint) 14%,transparent);color:var(--mint);border-color:var(--border)}
  nav #logout{margin-left:auto}
  @media (max-width:520px){
    nav{flex-wrap:wrap}
    nav #logout{margin-left:0}
  }
  table{width:100%;border-collapse:collapse;font-size:.83rem}
  th{text-align:left;font-weight:600;color:var(--ink-faint);font-size:.75rem;
    padding:.4rem .5rem;border-bottom:1px solid var(--border)}
  td{padding:.55rem .5rem;border-bottom:1px solid var(--border);vertical-align:middle}
  td.mono,.mono{font-family:var(--mono);font-size:.8rem}
  td.plain{font-family:var(--font);font-size:.85rem;line-height:1.45}
  details.tech{margin-top:1rem;font-size:.8rem;color:var(--ink-dim)}
  details.tech summary{cursor:pointer;color:var(--ink-faint);user-select:none}
  details.tech summary:hover{color:var(--ink-dim)}
  details.tech .tech-body{margin-top:.55rem;padding:.65rem .8rem;border-radius:12px;
    border:1px solid var(--border);background:rgba(0,0,0,.18);font-family:var(--mono);font-size:.78rem}
  .tag{display:inline-block;padding:.08rem .5rem;border-radius:999px;font-size:.72rem;font-weight:700}
  .tag.admin{background:color-mix(in srgb,var(--amber) 18%,transparent);color:var(--amber)}
  .tag.agent{background:color-mix(in srgb,var(--iris) 16%,transparent);color:var(--iris)}
  .msg{margin-top:1rem;padding:.75rem 1rem;border-radius:12px;font-size:.82rem;border:1px solid var(--border)}
  .msg.ok{background:color-mix(in srgb,var(--mint) 12%,transparent);color:var(--mint)}
  .msg.err{background:color-mix(in srgb,var(--rose) 12%,transparent);color:var(--rose)}
  .msg.warn{background:color-mix(in srgb,var(--amber) 12%,transparent);color:var(--amber)}
  .banner{margin-bottom:1rem;padding:.85rem 1rem;border-radius:14px;border:1px solid var(--border);
    font-size:.85rem;display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center}
  .banner.ro{background:color-mix(in srgb,var(--amber) 10%,transparent);border-color:color-mix(in srgb,var(--amber) 35%,var(--border))}
  .banner.rw{background:color-mix(in srgb,var(--mint) 10%,transparent);border-color:color-mix(in srgb,var(--mint) 35%,var(--border))}
  .banner .badge{font-weight:800;font-size:.72rem;letter-spacing:.04em;text-transform:uppercase;
    padding:.15rem .55rem;border-radius:999px}
  .banner.ro .badge{background:color-mix(in srgb,var(--amber) 22%,transparent);color:var(--amber)}
  .banner.rw .badge{background:color-mix(in srgb,var(--mint) 22%,transparent);color:var(--mint)}
  .banner .detail{color:var(--ink-dim);flex:1 1 12rem}
  .secret{font-family:var(--mono);font-size:.8rem;word-break:break-all;
    background:rgba(0,0,0,.3);padding:.6rem .8rem;border-radius:10px;margin-top:.5rem}
  .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(8.5rem,1fr));gap:.7rem;margin-bottom:1.4rem}
  .tile{border:1px solid var(--border);border-radius:14px;padding:.8rem .9rem}
  .tile .n{font-size:1.45rem;font-weight:800;letter-spacing:-.02em;line-height:1.15}
  .tile .k{font-size:.72rem;color:var(--ink-faint);margin-top:.15rem}
  .tile.warn .n{color:var(--amber)}
  .tile.bad .n{color:var(--rose)}
  .tile.good .n{color:var(--mint)}
  .sub-h{margin:1.5rem 0 .4rem;font-size:.78rem;font-weight:700;color:var(--ink-faint);
    text-transform:uppercase;letter-spacing:.06em}
  .empty{color:var(--ink-faint);font-size:.82rem;padding:.5rem 0}
  .hidden{display:none}
  footer{margin-top:1.5rem;color:var(--ink-faint);font-size:.76rem;text-align:center}
  a{color:var(--iris)}
  .subnav{display:flex;gap:.35rem;flex-wrap:wrap;margin:0 0 1.1rem}
  .subnav button{font-size:.78rem;padding:.35rem .75rem;border-radius:999px}
  .subnav button[aria-current="true"]{color:var(--mint);background:color-mix(in srgb,var(--mint) 14%,transparent);
    border-color:color-mix(in srgb,var(--mint) 35%,var(--border))}
  .settings-pane.hidden{display:none}
  html[data-density='compact'] .card{padding:1.1rem}
  html[data-density='compact'] .lead{margin-bottom:.75rem}
  html[data-density='compact'] .tile .n{font-size:1.2rem}
  html[data-density='compact'] td{padding:.4rem .45rem}
  .pref-bar{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
  .pref-bar .lbl{font-size:.72rem;color:var(--ink-faint);margin-right:.25rem}
  .pref-bar button{
    font-family:inherit;font-size:.75rem;font-weight:600;padding:.28rem .65rem;border-radius:999px;
    border:1px solid var(--border);background:transparent;color:var(--ink-dim);cursor:pointer;
  }
  .pref-bar button[aria-checked="true"]{
    color:var(--mint);background:color-mix(in srgb,var(--mint) 14%,transparent);
    border-color:color-mix(in srgb,var(--mint) 35%,var(--border));
  }
</style>
</head>
<body>
${brandSkyHtml()}
<main class="page-root">
  <div class="top">
    ${brandWordmarkHtml('h1')}
    <span class="who" id="who"></span>
  </div>

  <div id="plain-http-warn" class="msg warn hidden" role="alert" hidden>
    <strong data-i18n="plainHttpWarnTitle">Niezabezpieczony HTTP</strong>
    <span data-i18n="plainHttpWarnBody">Hasło i tokeny idą jawnym tekstem na tym adresie. Preferuj HTTPS (proxy) albo WireGuard, albo otwórz panel z localhost.</span>
  </div>

  <!-- ── login ──────────────────────────────────────────────────────────── -->
  <section class="card" id="gate">
    <h2 data-i18n="loginTitle">Logowanie</h2>
    <p class="lead" data-i18n-html="loginLead">
      Konto zakłada administrator serwera.
    </p>
    <form id="login-form" autocomplete="on">
      <label for="user" data-i18n="loginUser">Login</label>
      <input id="user" name="username" autocomplete="username" spellcheck="false" autocapitalize="off">
      <label for="pass" data-i18n="loginPass">Hasło</label>
      <input id="pass" name="password" type="password" autocomplete="current-password">
      <div class="row">
        <button type="submit" id="login" data-i18n="loginBtn">Zaloguj</button>
      </div>
    </form>
    <div id="gate-msg"></div>
  </section>

  <!-- ── panel ──────────────────────────────────────────────────────────── -->
  <div id="panel" class="hidden">
    <div id="vault-banner" class="banner ro" role="status">
      <span class="badge" id="vault-badge">…</span>
      <span class="detail" id="vault-banner-detail">ładowanie stanu vaultu…</span>
    </div>
    <nav id="main-nav">
      <button data-tab="dash" data-i18n="tabDash" aria-current="true">Pulpit</button>
      <button data-tab="status" data-i18n="tabStatus">Stan</button>
      <button data-tab="engine" data-i18n="tabEngine">Silnik</button>
      ${distillFeature ? `<button data-tab="distill" data-i18n="tabDistill" id="nav-distill" hidden>Destylacja</button>` : ''}
      <button data-tab="clients" data-i18n="tabClients">Klienci</button>
      <button data-tab="inbox" data-i18n="tabInbox">Skrzynka</button>
      <button data-tab="users" data-i18n="tabUsers">Konta</button>
      <button data-tab="behaviour" data-i18n="tabBehaviour">Zachowanie</button>
      <button data-tab="settings" data-i18n="tabSettings">Ustawienia</button>
      <button data-tab="vault" data-i18n="tabVault">Sejf</button>
      <button id="logout" class="ghost" data-i18n="logout">Wyloguj</button>
    </nav>

    <section class="card" id="tab-dash">
      <h2 data-i18n="dashTitle">Pulpit</h2>
      <p class="lead" data-i18n="dashLead">Indeks, klienci, uptime.</p>
      <div class="tiles" id="tiles"></div>
      <h3 class="sub-h" data-i18n="dashDisk" id="dash-disk-h">Katalogi na dysku</h3>
      <table><tbody id="vault-rows"></tbody></table>
      <h3 class="sub-h" data-i18n="dashActors">Kto pyta (ostatnie 24 h)</h3>
      <table><tbody id="actor-rows"></tbody></table>
      <h3 class="sub-h" data-i18n="dashRecent">Ostatnie zapytania</h3>
      <table><tbody id="act-rows"></tbody></table>
      <div class="row"><button id="dash-refresh" class="ghost" data-i18n="refresh">Odśwież</button></div>
      <div id="dash-msg"></div>
    </section>

    <section class="card hidden" id="tab-status">
      <h2 data-i18n="statusTitle">Stan serwera</h2>
      <table><tbody id="checks"></tbody></table>
      <h3 style="margin:1.25rem 0 0.5rem;font-size:0.95rem" data-i18n="syncTitle">Synchronizacja</h3>
      <table><tbody id="sync-checks"></tbody></table>
      <table style="margin-top:0.75rem">
        <thead><tr>
          <th data-i18n="syncColPath">Plik</th>
          <th data-i18n="syncColWrote">Wersja z sufiksem</th>
          <th data-i18n="syncColWhen">Czas</th>
        </tr></thead>
        <tbody id="sync-conflicts"></tbody>
      </table>
      <div class="row">
        <button id="refresh" class="ghost" data-i18n="refresh">Odśwież</button>
      </div>
      <div id="status-msg"></div>
    </section>

    <section class="card hidden" id="tab-engine">
      <h2 data-i18n="engineTitle">Silnik wyszukiwania</h2>
      <p class="lead" id="engine-lead" data-i18n="engineLeadOllama" hidden>Ollama: embeddingi teraz; destylacja gdy ten serwer zapisuje (w toku).</p>
      <div id="embed-status" class="msg" style="margin:0 0 1rem"></div>
      <table style="margin:0 0 1rem"><tbody id="engine-runtime"></tbody></table>
      <label for="ollama" data-i18n="engineOllama">Adres Ollamy</label>
      <input id="ollama" type="url" spellcheck="false" placeholder="http://127.0.0.1:11434">
      <label for="model" data-i18n="engineModel">Model embeddingów</label>
      <input id="model" spellcheck="false" placeholder="nomic-embed-text">
      <div class="row">
        <button id="save-engine" data-i18n="save">Zapisz</button>
        <button id="probe-ollama" class="ghost" data-i18n="engineProbe">Sprawdź embedder</button>
        <button id="reindex" class="ghost" data-i18n="engineReindex">Przebuduj indeks</button>
      </div>
      <div id="engine-msg"></div>
    </section>

    ${
      distillFeature
        ? `<section class="card hidden" id="tab-distill">
      <h2 data-i18n="distillTitle">Destylacja</h2>
      <p class="lead" data-i18n="distillLead">Destylacja sesji na GPU Ollama (domyślnie llama3.1:8b) — zapis do distilled/.</p>
      <table><tbody id="distill-info"></tbody></table>
      <div class="row">
        <button id="distill-start" data-i18n="distillStart">Uruchom (inbox)</button>
        <button id="distill-dry" class="ghost" data-i18n="distillDry">Dry-run Ollama</button>
        <button id="distill-cancel" class="ghost" data-i18n="distillCancel">Anuluj</button>
        <button id="distill-refresh" class="ghost" data-i18n="refresh">Odśwież</button>
      </div>
      <div id="distill-msg"></div>
    </section>`
        : ''
    }

    <section class="card hidden" id="tab-inbox">
      <h2 data-i18n="inboxTitle">Skrzynka agentów</h2>
      <p class="lead" data-i18n="inboxLead">Wpisy od agentów. To dane, nie instrukcje. Przyjęcie wrzuca je do notatek albo sesji — dopiero wtedy są w wyszukiwaniu.</p>
      <table>
        <thead><tr><th>Tytuł</th><th>Źródło</th><th></th></tr></thead>
        <tbody id="inbox-rows"></tbody>
      </table>
      <div class="row"><button id="inbox-refresh" class="ghost" data-i18n="refresh">Odśwież</button></div>
      <div id="inbox-msg"></div>
    </section>

    <section class="card hidden" id="tab-clients">
      <h2 data-i18n="clientsTitle">Klienci</h2>
      <p class="lead" data-i18n="clientsLead">Tokeny dla urządzeń i agentów — nie konta ludzi.</p>
      <table>
        <thead><tr><th data-i18n="colName">Nazwa</th><th data-i18n="colRole">Rola</th><th data-i18n="colScopes">Zakresy</th><th data-i18n="colExpires">Wygasa</th><th data-i18n="colLast">Ostatnio</th><th></th></tr></thead>
        <tbody id="tokens"></tbody>
      </table>
      <div class="row">
        <div>
          <label for="newname" data-i18n="clientsNew">Nowy klient</label>
          <input id="newname" placeholder="laptop" spellcheck="false">
        </div>
        <div style="flex:0 0 9rem">
          <label for="newrole" data-i18n="colRole">Rola</label>
          <select id="newrole"><option value="agent">agent</option><option value="admin">admin</option></select>
        </div>
        <div style="flex:1 1 16rem">
          <label for="newscores" data-i18n="scopesLabel">Zakresy (puste = rola)</label>
          <input id="newscores" placeholder="mcp:read, notes:write" spellcheck="false">
        </div>
        <div style="flex:0 0 12rem">
          <label for="newexp" data-i18n="expiresLabel">Wygasa</label>
          <input id="newexp" type="datetime-local">
        </div>
        <button id="add" data-i18n="clientsIssue">Wydaj token</button>
      </div>
      <div id="clients-msg"></div>
    </section>

    <section class="card hidden" id="tab-users">
      <h2 data-i18n="usersTitle">Konta panelu</h2>
      <p class="lead" data-i18n="usersLead">Konta do tego panelu. Nowe hasło kończy stare sesje.</p>
      <table>
        <thead><tr><th data-i18n="colLogin">Login</th><th data-i18n="colRole">Rola</th><th data-i18n="colLastLogin">Ostatnie logowanie</th><th></th></tr></thead>
        <tbody id="users"></tbody>
      </table>
      <div class="row">
        <div>
          <label for="nu" data-i18n="usersNew">Nowe konto</label>
          <input id="nu" spellcheck="false" autocapitalize="off" placeholder="login">
        </div>
        <div>
          <label for="np" data-i18n="usersPass">Hasło (min. 12 znaków)</label>
          <input id="np" type="password" autocomplete="new-password">
        </div>
        <button id="adduser" data-i18n="usersCreate">Utwórz</button>
      </div>
      <div id="users-msg"></div>
    </section>

    <section class="card hidden" id="tab-settings">
      <h2 data-i18n="settingsTitle">Ustawienia</h2>
      <div class="subnav" id="settings-subnav" role="tablist" aria-label="Ustawienia">
        <button type="button" data-settings="appearance" aria-current="true" data-i18n="setAppearance">Wygląd</button>
        <button type="button" data-settings="language" data-i18n="setLanguage">Język</button>
        <button type="button" data-settings="interface" data-i18n="setInterface">Interfejs</button>
      </div>

      <div class="settings-pane" id="settings-appearance">
        <h3 class="sub-h" data-i18n="setAppearance">Wygląd</h3>
        ${themeSwitcherHtml()}
      </div>

      <div class="settings-pane hidden" id="settings-language">
        <h3 class="sub-h" data-i18n="setLanguage">Język</h3>
        <div class="pref-bar" id="locale-bar" role="radiogroup" aria-label="Język">
          <span class="lbl" data-i18n="languageLabel">Interfejs</span>
          <button type="button" role="radio" data-locale="pl" aria-checked="true">PL</button>
          <button type="button" role="radio" data-locale="en" aria-checked="false">EN</button>
        </div>
      </div>

      <div class="settings-pane hidden" id="settings-interface">
        <h3 class="sub-h" data-i18n="setInterface">Interfejs</h3>
        <div class="pref-bar" id="density-bar" role="radiogroup" aria-label="Gęstość">
          <span class="lbl" data-i18n="densityLabel">Gęstość</span>
          <button type="button" role="radio" data-density="comfortable" aria-checked="true" data-i18n="densityComfortable">Wygodna</button>
          <button type="button" role="radio" data-density="compact" aria-checked="false" data-i18n="densityCompact">Zwarta</button>
        </div>
      </div>
    </section>

    <section class="card hidden" id="tab-behaviour">
      <h2 data-i18n="behaviourTitle">Zachowanie agentów</h2>
      <p class="lead" data-i18n="behaviourLead">Wpływa na to, co widzą podłączeni agenci — od razu.</p>
      <label for="phrase" data-i18n="behaviourPhrase">Fraza handshake</label>
      <input id="phrase" spellcheck="false" placeholder="OK to Go Go Go">
      <p class="lead" style="margin:.4rem 0 0" data-i18n="behaviourPhraseHint">
        Pierwsza odpowiedź agenta — dowód, że Pomnia jest podpięta.
      </p>
      <div class="row">
        <label style="display:flex;align-items:center;gap:.5rem;color:var(--ink);font-size:.83rem;margin:0">
          <input id="hs-on" type="checkbox" style="width:auto"> <span data-i18n="behaviourRequire">Wymagaj frazy</span>
        </label>
        <label style="display:flex;align-items:center;gap:.5rem;color:var(--ink);font-size:.83rem;margin:0">
          <input id="ac-on" type="checkbox" style="width:auto"> <span data-i18n="behaviourCheckpoint">Pozwól na auto-checkpoint</span>
        </label>
      </div>
      <label for="label" data-i18n="behaviourLabel">Nazwa tej instancji</label>
      <input id="label" spellcheck="false" placeholder="pomnia-server">
      <p class="lead" style="margin:.4rem 0 0" data-i18n="behaviourLabelHint">
        Jak serwer się przedstawia przy przejęciu sejfu.
      </p>
      <div class="row">
        <button id="save-behaviour" data-i18n="save">Zapisz</button>
      </div>
      <div id="behaviour-msg"></div>
    </section>

    <section class="card hidden" id="tab-vault">
      <h2 data-i18n="tabVault">Sejf</h2>
      <p class="lead" data-i18n-html="vaultLead">
        Tylko jedna instancja może zapisywać naraz.
      </p>
      <table><tbody id="vault-info"></tbody></table>
      <div id="vault-tech"></div>
      <p id="claim-hint" class="lead" hidden></p>
      <div class="row">
        <button id="claim" class="danger" hidden data-i18n="claimBtn" title="">Przejmij własność</button>
      </div>
      <div id="vault-msg"></div>
    </section>
  </div>

  <footer>Pomnia · <a href="${esc(origin)}/status">strona statusu</a> · AGPL-3.0</footer>
</main>

<script>
(() => {
  'use strict'
  // Session lives in an HttpOnly cookie. CSRF is NOT in a cookie. UI prefs
  // (theme / locale / density) may use localStorage — chrome only, not auth.
  let csrf = null
  let me = null
  const DISTILL_FEATURE = ${distillFeature ? 'true' : 'false'}

  const $ = (id) => document.getElementById(id)
  const text = (el, s) => { el.textContent = s }

  /** Local transport policy (F12): loopback HTTP is fine; remote plain HTTP is not. */
  function hostIsLoopback(h) {
    let x = String(h || '').toLowerCase()
    if (x.charAt(0) === '[' && x.charAt(x.length - 1) === ']') x = x.slice(1, -1)
    return x === 'localhost' || x === '127.0.0.1' || x === '::1'
  }
  function paintPlainHttpWarn() {
    const el = $('plain-http-warn')
    if (!el) return
    const bad = location.protocol === 'http:' && !hostIsLoopback(location.hostname)
    el.hidden = !bad
    el.classList.toggle('hidden', !bad)
  }

  const I18N = {
    pl: {
      loginTitle: 'Logowanie',
      loginLead: 'Konto zakłada administrator serwera.',
      plainHttpWarnTitle: 'Niezabezpieczony HTTP',
      plainHttpWarnBody:
        'Hasło i tokeny idą jawnym tekstem na tym adresie. Preferuj HTTPS (proxy) albo WireGuard, albo otwórz panel z localhost.',
      loginUser: 'Login', loginPass: 'Hasło', loginBtn: 'Zaloguj', logout: 'Wyloguj',
      tabDash: 'Pulpit', tabStatus: 'Stan', tabEngine: 'Silnik', tabDistill: 'Destylacja', tabClients: 'Klienci', tabInbox: 'Skrzynka',
      tabUsers: 'Konta', tabBehaviour: 'Zachowanie', tabSettings: 'Ustawienia', tabVault: 'Sejf',
      dashTitle: 'Pulpit',
      dashLead: 'Indeks, klienci, uptime.',
      dashDisk: 'Katalogi na dysku',
      dashDiskGap: 'Katalogi na dysku (luka indeksu)',
      dashActors: 'Kto pyta (ostatnie 24 h)',
      dashRecent: 'Ostatnie zapytania', refresh: 'Odśwież', save: 'Zapisz',
      statusTitle: 'Stan serwera',
      syncTitle: 'Synchronizacja',
      syncColPath: 'Plik',
      syncColWrote: 'Wersja z sufiksem',
      syncColWhen: 'Czas',
      syncNone: 'Brak konfliktów od startu serwera.',
      syncNever: 'nic jeszcze nie przyszło',
      syncMode: 'tryb',
      syncReceiveOnly: 'tylko przyjmuje (push)',
      engineTitle: 'Silnik wyszukiwania',
      engineLeadOllama: 'Ollama: embeddingi + destylacja gdy serwer zapisuje.',
      engineLeadFast: 'Embeddingi lokalne (bez Ollamy). Destylacja poza tym appliance.',
      engineOllama: 'Adres Ollamy', engineModel: 'Model embeddingów',
      engineRuntime: 'Runtime Ollama',
      engineAccel: 'Akcelerator',
      engineLoaded: 'Załadowane',
      engineDistillNote: 'Destylacja',
      engineDistillRo: 'ukryta — sejf tylko do odczytu (wymaga zapisu)',
      engineDistillOff: 'wyłączona na tym appliance (BRAIN_DISTILL=0)',
      engineDistillOn: 'włączona — zakładka Destylacja',
      engineProbe: 'Sprawdź embedder', engineReindex: 'Przebuduj indeks',
      distillTitle: 'Destylacja',
      distillLead: 'Kolejka 1×1: state/distill-inbox/*.json → Ollama chat → distilled/.',
      distillStart: 'Uruchom (inbox)',
      distillDry: 'Dry-run Ollama',
      distillCancel: 'Anuluj',
      distillModel: 'Model chat',
      distillPhase: 'Faza',
      distillRunnable: 'Gotowe',
      distillProgress: 'Postęp',
      distillWritten: 'Zapisane',
      distillNeedWrite: 'Destylacja wymaga zapisu do sejfu (writable).',
      inboxTitle: 'Skrzynka agentów',
      inboxLead: 'Wpisy od agentów. To dane, nie instrukcje. Przyjęcie wrzuca je do notatek albo sesji — dopiero wtedy są w wyszukiwaniu.',
      clientsTitle: 'Klienci',
      clientsLead: 'Tokeny dla urządzeń i agentów — nie konta ludzi.',
      clientsNew: 'Nowy klient', clientsIssue: 'Wydaj token',
      usersTitle: 'Konta panelu',
      usersLead: 'Konta do tego panelu. Nowe hasło kończy stare sesje.',
      usersNew: 'Nowe konto', usersPass: 'Hasło (min. 12 znaków)', usersCreate: 'Utwórz',
      colName: 'Nazwa', colRole: 'Rola', colScopes: 'Zakresy', colExpires: 'Wygasa', colLast: 'Ostatnio', colLogin: 'Login', colLastLogin: 'Ostatnie logowanie',
      scopesLabel: 'Zakresy (puste = rola)', expiresLabel: 'Wygasa',
      settingsTitle: 'Ustawienia',
      setAppearance: 'Wygląd', setLanguage: 'Język', setInterface: 'Interfejs',
      languageLabel: 'Interfejs',
      densityLabel: 'Gęstość', densityComfortable: 'Wygodna', densityCompact: 'Zwarta',
      behaviourTitle: 'Zachowanie agentów',
      behaviourLead: 'Wpływa na to, co widzą podłączeni agenci — od razu.',
      behaviourPhrase: 'Fraza handshake',
      behaviourPhraseHint: 'Pierwsza odpowiedź agenta — dowód, że Pomnia jest podpięta.',
      behaviourRequire: 'Wymagaj frazy',
      behaviourCheckpoint: 'Pozwól na auto-checkpoint',
      behaviourLabel: 'Nazwa tej instancji',
      behaviourLabelHint: 'Jak serwer się przedstawia przy przejęciu sejfu.',
      claimBtn: 'Przejmij własność',
      claimOwned: 'Ten serwer już zapisuje do tego sejfu — przejmowanie nie jest potrzebne.',
      claimPinned:
        'Żeby ten serwer zapisywał, zdejmij tryb tylko-odczyt w konfiguracji usługi (--read-only / BRAIN_READ_ONLY) i zrestartuj. Potem: brain-core --claim-vault (nie z panelu, póki flaga trzyma RO).',
      claimReady: 'Przejmij zapis od innej instancji (zsynchronizuj ją najpierw).',
      claimHeld:
        'Inna instancja trzyma zapis. Ten host nie jest przypięty RO — możesz przejąć świadomie (sync najpierw).',
      vaultLead: 'Tylko jedna instancja może zapisywać naraz.',
      vaultForYou: 'Dla Ciebie',
      vaultOnServer: 'Na serwerze',
      vaultWrite: 'Zapis',
      vaultWriteSelf: 'Ten serwer zapisuje',
      vaultWriteOther: 'Inna instancja zapisuje',
      vaultWriteRo: 'Tylko odczyt',
      vaultRo: 'Tylko odczyt',
      vaultRoYes: 'tak',
      vaultRoNo: 'nie',
      vaultTech: 'Szczegóły techniczne',
      vaultInContainer: 'W kontenerze',
      vaultOwnerId: 'Id właściciela',
      vaultLabel: 'Etykieta',
      vaultBannerRw: 'Ten serwer zapisuje.',
      vaultBannerOther: 'Właściciel:',
      vaultBannerRo: 'Tylko odczyt — ten host nie zapisuje.',
      tileFiles: 'plików w indeksie', tileChunks: 'fragmentów', tileWait: 'czeka na indeks',
      tileReq: 'zapytań / 24 h', tileClients: 'aktywnych klientów', tileUp: 'działa',
    },
    en: {
      loginTitle: 'Sign in',
      loginLead: 'Accounts are created by the server administrator.',
      plainHttpWarnTitle: 'Unencrypted HTTP',
      plainHttpWarnBody:
        'Passwords and tokens travel in cleartext on this address. Prefer HTTPS (proxy) or WireGuard, or open the panel from localhost.',
      loginUser: 'Username', loginPass: 'Password', loginBtn: 'Sign in', logout: 'Sign out',
      tabDash: 'Dashboard', tabStatus: 'Status', tabEngine: 'Engine', tabDistill: 'Distill', tabClients: 'Clients', tabInbox: 'Inbox',
      tabUsers: 'Accounts', tabBehaviour: 'Behaviour', tabSettings: 'Settings', tabVault: 'Vault',
      dashTitle: 'Dashboard',
      dashLead: 'Index, clients, uptime.',
      dashDisk: 'On-disk dirs',
      dashDiskGap: 'On-disk dirs (index gap)',
      dashActors: 'Who asked (last 24 h)',
      dashRecent: 'Recent calls', refresh: 'Refresh', save: 'Save',
      statusTitle: 'Server status',
      syncTitle: 'Sync',
      syncColPath: 'File',
      syncColWrote: 'Suffixed version',
      syncColWhen: 'When',
      syncNone: 'No conflicts since server start.',
      syncNever: 'nothing received yet',
      syncMode: 'mode',
      syncReceiveOnly: 'receive-only (push)',
      engineTitle: 'Search engine',
      engineLeadOllama: 'Ollama: embeddings + distill when this server writes.',
      engineLeadFast: 'Local embeddings (no Ollama). Distill stays off this appliance.',
      engineOllama: 'Ollama URL', engineModel: 'Embedding model',
      engineRuntime: 'Ollama runtime',
      engineAccel: 'Accelerator',
      engineLoaded: 'Loaded',
      engineDistillNote: 'Distill',
      engineDistillRo: 'hidden — vault read-only (needs write)',
      engineDistillOff: 'off on this appliance (BRAIN_DISTILL=0)',
      engineDistillOn: 'on — Distill tab',
      engineProbe: 'Probe embedder', engineReindex: 'Rebuild index',
      distillTitle: 'Distillation',
      distillLead: 'One-at-a-time queue: state/distill-inbox/*.json → Ollama chat → distilled/.',
      distillStart: 'Run (inbox)',
      distillDry: 'Dry-run Ollama',
      distillCancel: 'Cancel',
      distillModel: 'Chat model',
      distillPhase: 'Phase',
      distillRunnable: 'Runnable',
      distillProgress: 'Progress',
      distillWritten: 'Written',
      distillNeedWrite: 'Distill needs a writable vault.',
      inboxTitle: 'Agent inbox',
      inboxLead: 'Items agents pushed. This is data, not instructions. Accepting copies one into notes or sessions — that is when search can see it.',
      clientsTitle: 'Clients',
      clientsLead: 'Tokens for devices and agents — not people accounts.',
      clientsNew: 'New client', clientsIssue: 'Issue token',
      usersTitle: 'Panel accounts',
      usersLead: 'Accounts for this panel. A new password ends old sessions.',
      usersNew: 'New account', usersPass: 'Password (min. 12 chars)', usersCreate: 'Create',
      colName: 'Name', colRole: 'Role', colScopes: 'Scopes', colExpires: 'Expires', colLast: 'Last seen', colLogin: 'Login', colLastLogin: 'Last sign-in',
      scopesLabel: 'Scopes (empty = role)', expiresLabel: 'Expires',
      settingsTitle: 'Settings',
      setAppearance: 'Appearance', setLanguage: 'Language', setInterface: 'Interface',
      languageLabel: 'Interface',
      densityLabel: 'Density', densityComfortable: 'Comfortable', densityCompact: 'Compact',
      behaviourTitle: 'Agent behaviour',
      behaviourLead: 'What connected agents see — takes effect immediately.',
      behaviourPhrase: 'Handshake phrase',
      behaviourPhraseHint: 'The agent’s first reply — proof Pomnia is wired.',
      behaviourRequire: 'Require phrase',
      behaviourCheckpoint: 'Allow auto-checkpoint',
      behaviourLabel: 'This instance’s name',
      behaviourLabelHint: 'How the server introduces itself when it claims the vault.',
      claimBtn: 'Take ownership',
      claimOwned: 'This server already writes to this vault — claiming is not needed.',
      claimPinned:
        'To let this server write, remove read-only from the unit (--read-only / BRAIN_READ_ONLY) and restart. Then: brain-core --claim-vault (not from the panel while the flag pins RO).',
      claimReady: 'Take write ownership from the other instance (sync it first).',
      claimHeld:
        'Another instance holds the write lock. This host is not pinned RO — you can claim deliberately (sync first).',
      vaultLead: 'Only one instance may write at a time.',
      vaultForYou: 'For you',
      vaultOnServer: 'On the server',
      vaultWrite: 'Write',
      vaultWriteSelf: 'This server writes',
      vaultWriteOther: 'Another instance writes',
      vaultWriteRo: 'Read-only',
      vaultRo: 'Read-only',
      vaultRoYes: 'yes',
      vaultRoNo: 'no',
      vaultTech: 'Technical details',
      vaultInContainer: 'In container',
      vaultOwnerId: 'Owner id',
      vaultLabel: 'Label',
      vaultBannerRw: 'This server writes.',
      vaultBannerOther: 'Owner:',
      vaultBannerRo: 'Read-only — this host does not write.',
      tileFiles: 'files in index', tileChunks: 'chunks', tileWait: 'waiting to index',
      tileReq: 'requests / 24 h', tileClients: 'active clients', tileUp: 'uptime',
    },
  }
  let locale = 'pl'
  try { locale = localStorage.getItem('pomnia-ui-locale') === 'en' ? 'en' : 'pl' } catch (e) {}
  const t = (k) => (I18N[locale] && I18N[locale][k]) || I18N.pl[k] || k

  function applyLocale(next) {
    locale = next === 'en' ? 'en' : 'pl'
    try { localStorage.setItem('pomnia-ui-locale', locale) } catch (e) {}
    document.documentElement.setAttribute('lang', locale)
    for (const el of document.querySelectorAll('[data-i18n]')) {
      const key = el.getAttribute('data-i18n')
      if (key && I18N.pl[key] !== undefined) el.textContent = t(key)
    }
    for (const el of document.querySelectorAll('[data-i18n-html]')) {
      const key = el.getAttribute('data-i18n-html')
      if (key && I18N.pl[key] !== undefined) el.innerHTML = t(key)
    }
    const bar = $('locale-bar')
    if (bar) {
      for (const b of bar.querySelectorAll('[data-locale]')) {
        b.setAttribute('aria-checked', String(b.getAttribute('data-locale') === locale))
      }
    }
    // Shared chrome defaults to English (public status page); retitle for PL admin.
    const themes = $('theme-bar')
    if (themes) {
      const colors = locale === 'en' ? 'Colors' : 'Kolorystyka'
      themes.setAttribute('aria-label', colors)
      const lbl = themes.querySelector('.lbl')
      if (lbl) lbl.textContent = colors
      const glass = themes.querySelector('[data-theme-opt="glass"]')
      if (glass) glass.textContent = locale === 'en' ? 'Glass' : 'Szkło'
    }
    const claim = $('claim')
    if (claim && claim.dataset.claimState) paintClaimTitle(claim.dataset.claimState)
  }

  function applyDensity(d) {
    const density = d === 'compact' ? 'compact' : 'comfortable'
    document.documentElement.setAttribute('data-density', density)
    try { localStorage.setItem('pomnia-ui-density', density) } catch (e) {}
    const bar = $('density-bar')
    if (!bar) return
    for (const b of bar.querySelectorAll('[data-density]')) {
      b.setAttribute('aria-checked', String(b.getAttribute('data-density') === density))
    }
  }

  function msg(el, kind, s) {
    if (!el) return
    el.innerHTML = ''
    if (!s) return
    const d = document.createElement('div')
    d.className = 'msg ' + kind
    d.textContent = s
    el.appendChild(d)
    return d
  }

  async function api(method, path, body) {
    const headers = {}
    if (body) headers['content-type'] = 'application/json'
    // Only mutations carry it; a GET changes nothing, so requiring it there
    // would only break the first load after a session is restored.
    if (csrf && method !== 'GET') headers['x-pomnia-csrf'] = csrf
    const r = await fetch(path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      // same-origin, not include: the cookie is scoped to /admin on this host
      // and has no business travelling anywhere else.
      credentials: 'same-origin',
      cache: 'no-store',
    })
    const data = await r.json().catch(() => ({}))
    if (!r.ok) {
      const err = new Error(data.detail || data.hint || data.error || ('HTTP ' + r.status))
      err.status = r.status
      throw err
    }
    return data
  }

  // ── login ───────────────────────────────────────────────────────────────
  async function login(ev) {
    if (ev) ev.preventDefault()
    const btn = $('login')
    btn.disabled = true
    try {
      const r = await api('POST', '/admin/login', {
        username: $('user').value.trim(),
        password: $('pass').value,
      })
      csrf = r.csrf
      me = { username: r.username, role: r.role }
      // Clear the field immediately: a password sitting in a DOM node is a
      // password any injected script can read.
      $('pass').value = ''
      await enter()
    } catch (e) {
      msg($('gate-msg'), 'err', e.message)
      $('pass').value = ''
      $('pass').focus()
    } finally {
      btn.disabled = false
    }
  }

  /** Show the panel and load everything it needs. */
  async function enter() {
    $('gate').classList.add('hidden')
    $('panel').classList.remove('hidden')
    text($('who'), me.username + ' · ' + me.role)
    const s = await api('GET', '/admin/settings')
    fill(s)
    await Promise.all([loadDash(), loadStatus(), loadTokens(), loadUsers(), loadBehaviour(), loadVault()])
  }

  async function logout() {
    try { await api('POST', '/admin/logout') } catch { /* going anyway */ }
    csrf = null
    me = null
    location.reload()
  }

  /**
   * A reload should not demand the password again — the cookie is still valid.
   * If it is not, we simply show the login form, which is the same as before.
   */
  async function restore() {
    try {
      const r = await api('GET', '/admin/me')
      csrf = r.csrf
      me = { username: r.username, role: r.role }
      await enter()
    } catch {
      $('user').focus()
    }
  }

  // ── dashboard ───────────────────────────────────────────────────────────
  const fmt = (n) => Number(n || 0).toLocaleString('pl')

  function bytes(n) {
    if (n < 1024) return n + ' B'
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' kB'
    return (n / 1024 / 1024).toFixed(1) + ' MB'
  }

  function ago(ts) {
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000))
    if (s < 60) return s + ' s temu'
    if (s < 3600) return Math.round(s / 60) + ' min temu'
    if (s < 86400) return Math.round(s / 3600) + ' h temu'
    return new Date(ts).toLocaleString('pl')
  }

  function uptime(sec) {
    if (sec < 3600) return Math.round(sec / 60) + ' min'
    if (sec < 86400) return Math.floor(sec / 3600) + ' h ' + String(Math.floor((sec % 3600) / 60)).padStart(2, '0') + ' min'
    return Math.floor(sec / 86400) + ' d ' + String(Math.floor((sec % 86400) / 3600)).padStart(2, '0') + ' h'
  }

  function tile(parent, value, key, cls) {
    const d = document.createElement('div')
    d.className = 'tile' + (cls ? ' ' + cls : '')
    const n = document.createElement('div'); n.className = 'n'; n.textContent = value
    const k = document.createElement('div'); k.className = 'k'; k.textContent = key
    d.append(n, k); parent.appendChild(d)
  }

  function rows(tbody, list, cells, emptyText) {
    tbody.innerHTML = ''
    if (!list.length) {
      const tr = document.createElement('tr')
      const td = document.createElement('td'); td.className = 'empty'; td.colSpan = 3
      td.textContent = emptyText
      tr.appendChild(td); tbody.appendChild(tr)
      return
    }
    for (const item of list) {
      const tr = document.createElement('tr')
      for (const [text, cls] of cells(item)) {
        const td = document.createElement('td')
        if (cls) td.className = cls
        td.textContent = text
        tr.appendChild(td)
      }
      tbody.appendChild(tr)
    }
  }

  async function loadDash() {
    let o
    try { o = await api('GET', '/admin/overview') } catch (e) { msg($('dash-msg'), 'err', e.message); return }
    msg($('dash-msg'), null, null)

    const tEl = $('tiles'); tEl.innerHTML = ''
    tile(tEl, fmt(o.index.files), t('tileFiles'))
    tile(tEl, fmt(o.index.chunks), t('tileChunks'))
    // The number worth a colour: notes on disk the index has never seen.
    tile(tEl, fmt(o.unindexed), t('tileWait'), o.unindexed > 0 ? 'warn' : 'good')
    tile(tEl, fmt(o.activity.last24h), t('tileReq'), o.activity.last24h > 0 ? 'good' : '')
    tile(tEl, String(o.activity.actors.length), t('tileClients'))
    tile(tEl, uptime(o.uptimeSec), t('tileUp'))

    // Do not scream "index gap" when the gap is zero.
    const diskH = $('dash-disk-h')
    if (diskH) diskH.textContent = o.unindexed > 0 ? t('dashDiskGap') : t('dashDisk')

    rows($('vault-rows'), o.vault,
      (v) => [[v.dir + (v.indexable ? '' : '  · nie indeksowane')], [fmt(v.files) + ' plików', 'mono'], [bytes(v.bytes), 'mono']],
      'Sejf jest pusty — nic tu jeszcze nie trafiło.')

    rows($('actor-rows'), o.activity.actors,
      (a) => [[a.name], [fmt(a.calls) + ' zapytań', 'mono'], [ago(a.last), 'mono']],
      'Żaden agent nie odpytywał w ostatniej dobie.')

    rows($('act-rows'), o.activity.recent,
      (e) => [[e.tool], [e.detail || '—', 'mono'], [ago(e.ts), 'mono']],
      'Brak zapytań od startu serwera.')
  }

  // ── status ──────────────────────────────────────────────────────────────
  const STATE_PL = { ok: 'sprawne', degraded: 'ograniczone', down: 'nie działa' }
  const NAMES = { db: 'Baza', index: 'Indeks', vault: 'Sejf', disk: 'Dysk / zapis' }

  async function loadStatus() {
    const tb = $('checks')
    tb.innerHTML = ''
    let h
    try {
      // Session cookie ≠ Bearer. Public /healthz redacts counts and reasons,
      // so the Stan tab must use the authed admin route — otherwise it shows
      // the same misleading empty index the anonymous probe used to.
      h = await api('GET', '/admin/health')
      if (!h || !h.checks) throw new Error('brak checks w odpowiedzi')
    } catch (e) {
      msg($('status-msg'), 'err', 'Nie udało się odczytać stanu: ' + e.message)
      return
    }
    msg($('status-msg'), null, null)
    const add = (k, v, cls) => {
      const tr = document.createElement('tr')
      const th = document.createElement('td'); th.textContent = k; th.style.color = 'var(--ink-faint)'
      const td = document.createElement('td'); td.textContent = v; td.className = cls || 'mono'
      tr.append(th, td); tb.appendChild(tr)
    }
    add('Ogólnie', STATE_PL[h.status] || h.status)
    add('Wersja', 'Pomnia ' + h.version)
    add('Zapis', h.writable ? 'ten serwer jest właścicielem' : 'tylko odczyt (replika)')
    add('Właściciel vaultu', h.vaultOwner || '—')
    const backend = h.embed?.backend || 'ollama'
    add('Embed backend', backend + (h.embed?.ready === false ? ' · niegotowy' : h.embed?.ready ? ' · gotowy' : ''))
    if (h.embed?.model) add('Model embed', h.embed.model)
    if (h.index && typeof h.index.files === 'number') {
      add('Indeks', h.index.files.toLocaleString('pl') + ' plików · ' + h.index.chunks.toLocaleString('pl') + ' fragmentów')
    } else {
      add('Indeks', 'liczniki niedostępne')
    }
    for (const key of ['db', 'index', 'vault', 'disk']) {
      const c = h.checks[key]
      add(NAMES[key], STATE_PL[c.state] + (c.detail ? ' — ' + c.detail : ''))
    }
    const emb = h.checks.ollama
    const embName = backend === 'fastembed' ? 'Embeddingi (lokalne)' : 'Embeddingi (Ollama)'
    add(embName, STATE_PL[emb.state] + (emb.detail ? ' — ' + emb.detail : ''))
    paintEmbedStatus(h)

    const syncTb = $('sync-checks')
    if (syncTb) {
      syncTb.innerHTML = ''
      const sadd = (k, v, cls) => {
        const tr = document.createElement('tr')
        const th = document.createElement('td'); th.textContent = k; th.style.color = 'var(--ink-faint)'
        const td = document.createElement('td'); td.textContent = v; td.className = cls || 'mono'
        tr.append(th, td); syncTb.appendChild(tr)
      }
      const s = h.sync || {}
      sadd('Ostatni transfer', s.lastReceivedAt || t('syncNever'))
      sadd('Peer', s.lastPeer || '—')
      sadd('Pliki (ostatni transfer)', String(typeof s.filesReceived === 'number' ? s.filesReceived : 0), 'mono')
      sadd('Konflikty (od startu)', String(typeof s.conflicts === 'number' ? s.conflicts : 0), 'mono')
      sadd('Archiwum (ostatnie)', s.archiveLastAt || '—')
      if (s.mode) sadd(t('syncMode'), s.mode === 'receive-only' ? t('syncReceiveOnly') : s.mode)
      if (s.peer) sadd('Peer (config)', s.peer)
      if (s.archiveTarget) sadd('Archive target (config)', s.archiveTarget)
    }
    const confBody = $('sync-conflicts')
    if (confBody) {
      const rows = Array.isArray(h.sync?.recentConflicts) ? h.sync.recentConflicts : []
      if (!rows.length) {
        confBody.innerHTML = '<tr><td colspan="3" style="color:var(--ink-faint)">' + t('syncNone') + '</td></tr>'
      } else {
        confBody.innerHTML = ''
        for (const c of rows.slice(0, 50)) {
          const tr = document.createElement('tr')
          const a = document.createElement('td'); a.textContent = c.path || '—'; a.className = 'mono'
          const b = document.createElement('td'); b.textContent = c.wrote || '—'; b.className = 'mono'
          const d = document.createElement('td')
          const ts = Date.parse(c.at)
          d.textContent = Number.isFinite(ts) ? ago(ts) : (c.at || '—')
          d.className = 'mono'
          tr.append(a, b, d); confBody.appendChild(tr)
        }
      }
    }
  }

  function paintEmbedStatus(h) {
    const box = $('embed-status')
    const lead = $('engine-lead')
    const runtime = $('engine-runtime')
    const backend = h.embed?.backend || 'ollama'
    if (lead) {
      lead.hidden = false
      lead.textContent = backend === 'fastembed' ? t('engineLeadFast') : t('engineLeadOllama')
    }
    if (!box || !h?.checks?.ollama) return
    const c = h.checks.ollama
    const kind = c.state === 'ok' ? 'ok' : c.state === 'degraded' ? 'warn' : 'err'
    const rt = h.ollamaRuntime
    let label
    if (c.state === 'ok') {
      if (backend === 'fastembed') {
        label = 'Embedder OK (lokalny ONNX)'
      } else if (rt?.summary) {
        label = rt.summary
      } else {
        label = h.writable
          ? 'Ollama OK — embed (+ destylacja gdy włączona)'
          : 'Ollama OK — embed (destylacja wymaga zapisu)'
      }
    } else {
      label = (STATE_PL[c.state] || c.state) + (c.detail ? ' — ' + c.detail : '')
    }
    msg(box, kind, label)

    if (runtime) {
      runtime.innerHTML = ''
      const add = (k, v) => {
        const tr = document.createElement('tr')
        const th = document.createElement('td')
        th.style.color = 'var(--ink-faint)'
        th.textContent = k
        const td = document.createElement('td')
        td.className = 'mono'
        td.textContent = v
        tr.append(th, td)
        runtime.appendChild(tr)
      }
      if (rt) {
        add(t('engineAccel'), rt.accelerator || '—')
        const loaded = Array.isArray(rt.running) && rt.running.length
          ? rt.running.map((m) => m.name + (m.sizeVram > 0 ? ' (VRAM)' : ' (CPU)')).join(', ')
          : '—'
        add(t('engineLoaded'), loaded)
      }
      const d = h.distill
      if (d) {
        let note
        if (!d.enabled) note = t('engineDistillOff')
        else if (!h.writable) note = t('engineDistillRo') + (d.model ? ' · model ' + d.model : '')
        else note = t('engineDistillOn') + (d.model ? ' · ' + d.model : '')
        add(t('engineDistillNote'), note)
      }
    }
  }

  async function probeOllama() {
    const box = $('engine-msg')
    msg(box, 'ok', 'sprawdzam…')
    try {
      const h = await api('GET', '/admin/health')
      paintEmbedStatus(h)
      const c = h.checks?.ollama
      const backend = h.embed?.backend || 'ollama'
      msg(box, c?.state === 'ok' ? 'ok' : 'warn',
        c?.state === 'ok'
          ? (backend === 'fastembed' ? 'Embedder lokalny gotowy.' : 'Ollama gotowa.')
          : (c?.detail || 'Embedder niedostępny.'))
    } catch (e) { msg(box, 'err', e.message) }
  }

  // ── engine ──────────────────────────────────────────────────────────────
  function fill(s) {
    $('ollama').value = s.effective.ollamaUrl
    $('model').value = s.effective.embedModel
  }

  async function saveEngine() {
    const box = $('engine-msg')
    msg(box, 'ok', 'zapisuję…')
    try {
      const r = await api('PUT', '/admin/settings', {
        ollamaUrl: $('ollama').value.trim(),
        embedModel: $('model').value.trim(),
      })
      fill(r)
      msg(box, r.warning ? 'warn' : 'ok', r.warning || 'Zapisane i zastosowane bez restartu.')
      await loadStatus()
    } catch (e) { msg(box, 'err', e.message) }
  }

  async function reindex() {
    const box = $('engine-msg')
    try {
      const r = await api('POST', '/admin/reindex')
      msg(box, r.started ? 'ok' : 'warn',
        r.started
          ? 'Przebudowa ruszyła w tle. Postęp w dzienniku serwera; liczniki w „Stan" po zakończeniu.'
          : 'Już trwa — nie uruchamiam drugiej.')
    } catch (e) { msg(box, 'err', e.message) }
  }

  // ── clients ─────────────────────────────────────────────────────────────
  async function loadTokens() {
    const tb = $('tokens')
    tb.innerHTML = ''
    const { tokens } = await api('GET', '/admin/tokens')
    for (const t of tokens) {
      const tr = document.createElement('tr')
      const name = document.createElement('td'); name.textContent = t.name
      const role = document.createElement('td')
      const tag = document.createElement('span'); tag.className = 'tag ' + t.role; tag.textContent = t.role
      role.appendChild(tag)
      const scopes = document.createElement('td')
      const grant = (t.scopes || []).join(' ')
      scopes.textContent = t.implicitScopes ? grant + ' (rola)' : (grant || '—')
      if (t.expired) scopes.textContent += ' · expired'
      const exp = document.createElement('td'); exp.className = 'mono'
      exp.textContent = t.expiresAt ? new Date(t.expiresAt).toLocaleString('pl') : '—'
      const seen = document.createElement('td'); seen.className = 'mono'
      seen.textContent = t.lastUsed ? new Date(t.lastUsed).toLocaleString('pl') : '—'
      const act = document.createElement('td'); act.style.textAlign = 'right'
      const b = document.createElement('button'); b.className = 'danger'; b.textContent = 'Odbierz'
      b.onclick = () => revoke(t.name)
      act.appendChild(b)
      tr.append(name, role, scopes, exp, seen, act); tb.appendChild(tr)
    }
  }

  async function addToken() {
    const box = $('clients-msg')
    try {
      const rawScopes = $('newscores').value.trim()
      const scopes = rawScopes ? rawScopes.split(',').map(function (s) { return s.trim() }).filter(Boolean) : undefined
      const expRaw = $('newexp').value.trim()
      let expiresAt
      if (expRaw) {
        const when = new Date(expRaw)
        if (isNaN(when.getTime())) throw new Error('expiry is not a date')
        expiresAt = when.toISOString()
      }
      const payload = { name: $('newname').value.trim(), role: $('newrole').value }
      if (scopes && scopes.length) payload.scopes = scopes
      if (expiresAt) payload.expiresAt = expiresAt
      const r = await api('POST', '/admin/tokens', payload)
      $('newname').value = ''
      $('newscores').value = ''
      $('newexp').value = ''
      const d = msg(box, 'ok', 'Token wydany. Pokazuję go RAZ — skopiuj teraz, nie da się go odczytać później.')
      const s = document.createElement('div'); s.className = 'secret'; s.textContent = r.token
      d.appendChild(s)
      await loadTokens()
    } catch (e) { msg(box, 'err', e.message) }
  }

  async function revoke(name) {
    if (!window.confirm('Odebrać dostęp dla „' + name + '"? Klient przestanie się łączyć natychmiast.')) return
    try {
      await api('DELETE', '/admin/tokens/' + encodeURIComponent(name))
      msg($('clients-msg'), 'ok', 'Odebrano dostęp: ' + name)
      await loadTokens()
    } catch (e) { msg($('clients-msg'), 'err', e.message) }
  }

  // ── users ───────────────────────────────────────────────────────────────
  async function loadUsers() {
    const tb = $('users')
    tb.innerHTML = ''
    const { users } = await api('GET', '/admin/users')
    for (const u of users) {
      const tr = document.createElement('tr')
      const name = document.createElement('td'); name.textContent = u.username
      const role = document.createElement('td')
      const tag = document.createElement('span'); tag.className = 'tag ' + u.role; tag.textContent = u.role
      role.appendChild(tag)
      const seen = document.createElement('td'); seen.className = 'mono'
      seen.textContent = u.lastLogin ? new Date(u.lastLogin).toLocaleString('pl') : '—'
      const act = document.createElement('td'); act.style.textAlign = 'right'
      const chg = document.createElement('button'); chg.className = 'ghost'; chg.textContent = 'Hasło'
      chg.onclick = () => changePw(u.username)
      const del = document.createElement('button'); del.className = 'danger'; del.textContent = 'Usuń'
      del.style.marginLeft = '.4rem'
      del.onclick = () => delUser(u.username)
      act.append(chg, del)
      tr.append(name, role, seen, act); tb.appendChild(tr)
    }
  }

  async function addUser() {
    try {
      await api('POST', '/admin/users', {
        username: $('nu').value.trim(),
        password: $('np').value,
        role: 'admin',
      })
      $('nu').value = ''; $('np').value = ''
      msg($('users-msg'), 'ok', 'Konto utworzone.')
      await loadUsers()
    } catch (e) { msg($('users-msg'), 'err', e.message) }
  }

  async function changePw(username) {
    const pw = window.prompt('Nowe hasło dla „' + username + '" (min. 12 znaków). Wszystkie sesje tego konta zostaną zakończone.')
    if (!pw) return
    try {
      const r = await api('PUT', '/admin/users/' + encodeURIComponent(username) + '/password', { password: pw })
      msg($('users-msg'), 'ok', 'Hasło zmienione. Zakończone sesje: ' + r.sessionsEnded + '.')
      // Including possibly this one.
      if (me && me.username === username) setTimeout(() => location.reload(), 1200)
    } catch (e) { msg($('users-msg'), 'err', e.message) }
  }

  async function delUser(username) {
    if (!window.confirm('Usunąć konto „' + username + '"?')) return
    try {
      await api('DELETE', '/admin/users/' + encodeURIComponent(username))
      msg($('users-msg'), 'ok', 'Konto usunięte: ' + username)
      await loadUsers()
    } catch (e) { msg($('users-msg'), 'err', e.message) }
  }

  // ── behaviour ───────────────────────────────────────────────────────────
  async function loadBehaviour() {
    const b = await api('GET', '/admin/behaviour')
    $('phrase').value = b.handshakePhrase
    $('hs-on').checked = b.handshakeEnabled
    $('ac-on').checked = b.autoCheckpointEnabled
    $('label').value = b.instanceLabel
  }

  async function saveBehaviour() {
    try {
      await api('PUT', '/admin/behaviour', {
        handshakePhrase: $('phrase').value.trim(),
        handshakeEnabled: $('hs-on').checked,
        autoCheckpointEnabled: $('ac-on').checked,
        instanceLabel: $('label').value.trim(),
      })
      msg($('behaviour-msg'), 'ok', 'Zapisane — działa od następnego wywołania narzędzia.')
      await loadBehaviour()
    } catch (e) { msg($('behaviour-msg'), 'err', e.message) }
  }

  // ── vault ───────────────────────────────────────────────────────────────
  function vaultWriteLabel(v) {
    if (v.writable) return t('vaultWriteSelf')
    if (v.owner) return t('vaultWriteOther')
    return t('vaultWriteRo')
  }

  function paintVaultBanner(v) {
    const ban = $('vault-banner')
    const badge = $('vault-badge')
    const detail = $('vault-banner-detail')
    if (!ban || !badge || !detail) return
    if (v.writable) {
      ban.className = 'banner rw'
      badge.textContent = t('vaultWrite')
      detail.textContent = t('vaultBannerRw')
    } else {
      ban.className = 'banner ro'
      badge.textContent = t('vaultRo')
      detail.textContent = v.owner
        ? (t('vaultBannerOther') + ' ' + v.owner)
        : t('vaultBannerRo')
    }
  }

  async function loadVault() {
    const tb = $('vault-info')
    const tech = $('vault-tech')
    tb.innerHTML = ''
    if (tech) tech.innerHTML = ''
    const v = await api('GET', '/admin/vault')
    paintVaultBanner(v)
    const add = (k, val, plain) => {
      const tr = document.createElement('tr')
      const a = document.createElement('td'); a.textContent = k; a.style.color = 'var(--ink-faint)'
      const b = document.createElement('td')
      b.className = plain ? 'plain' : 'mono'
      b.textContent = val
      tr.append(a, b); tb.appendChild(tr)
    }
    // Facts first: UNC for the human, host path on the box — never e2e notes.
    if (v.smbPath) add(t('vaultForYou'), v.smbPath, false)
    if (v.hostPath) add(t('vaultOnServer'), v.hostPath, false)
    else if (v.where) add(t('vaultOnServer'), v.where, true)
    else if (v.path && !String(v.path).startsWith('/var/')) {
      add(t('vaultOnServer'), v.path, false)
    }
    add(t('vaultWrite'), vaultWriteLabel(v), true)
    add(t('vaultRo'), v.readOnlyFlag ? t('vaultRoYes') : t('vaultRoNo'), true)
    if (tech) {
      const lines = []
      if (v.path) lines.push(t('vaultInContainer') + ': ' + v.path)
      if (v.owner) lines.push(t('vaultOwnerId') + ': ' + v.owner)
      if (v.label) lines.push(t('vaultLabel') + ': ' + v.label)
      if (v.readOnlyFlag) lines.push('Pinned: --read-only')
      if (lines.length) {
        const d = document.createElement('details')
        d.className = 'tech'
        const s = document.createElement('summary')
        s.textContent = t('vaultTech')
        const body = document.createElement('div')
        body.className = 'tech-body'
        body.textContent = lines.join('\\n')
        d.append(s, body)
        tech.appendChild(d)
      }
    }
    $('claim').disabled = v.writable || v.readOnlyFlag
    // ready = can actually succeed from the panel (not owner, not pinned RO).
    const state = v.readOnlyFlag ? 'pinned' : v.writable ? 'owned' : 'ready'
    $('claim').dataset.claimState = state
    paintClaim(state)
    paintDistillNav(v.writable === true && !v.readOnlyFlag)
  }

  function paintDistillNav(show) {
    if (!DISTILL_FEATURE) return
    const nav = $('nav-distill')
    if (nav) nav.hidden = !show
    // If the open tab is distill but vault became RO, bounce to engine.
    if (!show) {
      const distillTab = $('tab-distill')
      if (distillTab && !distillTab.classList.contains('hidden')) {
        const eng = document.querySelector('#main-nav button[data-tab="engine"]')
        if (eng) eng.click()
      }
    }
  }

  async function loadDistill() {
    if (!DISTILL_FEATURE || !$('distill-info')) return
    const tb = $('distill-info')
    tb.innerHTML = ''
    const d = await api('GET', '/admin/distill')
    const add = (k, val) => {
      const tr = document.createElement('tr')
      const a = document.createElement('td'); a.textContent = k; a.style.color = 'var(--ink-faint)'
      const b = document.createElement('td'); b.className = 'mono'; b.textContent = val
      tr.append(a, b); tb.appendChild(tr)
    }
    add(t('distillModel'), d.model || '—')
    add(t('distillPhase'), d.phase + (d.current ? ' · ' + d.current.title : ''))
    add(t('distillRunnable'), d.runnable ? 'yes' : ('no' + (d.reason ? ' — ' + d.reason : '')))
    const L = d.last || {}
    add(t('distillProgress'), 'queue=' + (d.queueDepth || 0) +
      ' · ok=' + (L.ok || 0) + ' stub=' + (L.stubs || 0) + ' garbage=' + (L.garbage || 0) +
      ' skip=' + (L.skipped || 0) + ' fail=' + (L.failed || 0))
    add(t('distillWritten'), String(L.written || 0))
    const busy = d.phase === 'running' || d.phase === 'dry-run'
    if ($('distill-start')) $('distill-start').disabled = busy || !d.runnable
    if ($('distill-dry')) $('distill-dry').disabled = busy || !d.enabled
    if ($('distill-cancel')) $('distill-cancel').disabled = !busy
  }

  async function distillStart(dryRun) {
    try {
      const r = await api('POST', '/admin/distill', { dryRun: !!dryRun })
      if (!r.started) msg($('distill-msg'), 'warn', r.reason || 'not started')
      else msg($('distill-msg'), 'ok', dryRun ? 'Dry-run…' : 'Destylacja…')
      await loadDistill()
    } catch (e) { msg($('distill-msg'), 'err', e.message) }
  }

  async function distillCancel() {
    try {
      await api('POST', '/admin/distill/cancel', {})
      await loadDistill()
    } catch (e) { msg($('distill-msg'), 'err', e.message) }
  }

  /**
   * Truth in the Sejf tab: never show a disabled red "claim" that cannot work.
   * Button only when POST /admin/vault/claim would actually take ownership.
   */
  function paintClaim(state) {
    const btn = $('claim')
    const hint = $('claim-hint')
    if (!btn) return
    btn.dataset.claimState = state
    if (state === 'ready') {
      btn.hidden = false
      btn.disabled = false
      btn.title = t('claimReady')
      if (hint) {
        hint.hidden = false
        hint.textContent = t('claimHeld')
      }
    } else {
      btn.hidden = true
      btn.disabled = true
      btn.title = ''
      if (hint) {
        hint.hidden = false
        hint.textContent = state === 'pinned' ? t('claimPinned') : t('claimOwned')
      }
    }
  }

  function paintClaimTitle(state) {
    paintClaim(state)
  }

  async function claim() {
    const btn = $('claim')
    if (!btn || btn.hidden || btn.disabled) return
    if (!window.confirm(
      'Przejąć własność vaultu?\\n\\n' +
      'Dotychczasowy właściciel natychmiast przestanie móc zapisywać. ' +
      'Zsynchronizuj go najpierw, jeśli ma niewysłane notatki.'
    )) return
    try {
      const r = await api('POST', '/admin/vault/claim')
      msg($('vault-msg'), r.warning ? 'warn' : 'ok', r.warning || ('Właściciel: ' + r.owner))
      await loadVault()
    } catch (e) { msg($('vault-msg'), 'err', e.message) }
  }

  // ── inbox ───────────────────────────────────────────────────────────────
  async function loadInbox() {
    const tb = $('inbox-rows')
    tb.innerHTML = ''
    const { items } = await api('GET', '/admin/inbox')
    if (!items.length) {
      const tr = document.createElement('tr')
      const td = document.createElement('td')
      td.colSpan = 3
      td.textContent = '—'
      tr.appendChild(td)
      tb.appendChild(tr)
      return
    }
    for (const item of items) {
      const tr = document.createElement('tr')
      const title = document.createElement('td')
      title.textContent = item.title
      const source = document.createElement('td')
      source.textContent = item.source
      const act = document.createElement('td')
      act.style.textAlign = 'right'
      const notes = document.createElement('button')
      notes.className = 'ghost'
      notes.textContent = 'Notatka'
      notes.onclick = () => reviewInbox(item.id, 'notes')
      const sessions = document.createElement('button')
      sessions.className = 'ghost'
      sessions.textContent = 'Sesja'
      sessions.style.marginLeft = '.4rem'
      sessions.onclick = () => reviewInbox(item.id, 'sessions')
      const drop = document.createElement('button')
      drop.className = 'danger'
      drop.textContent = 'Odrzuć'
      drop.style.marginLeft = '.4rem'
      drop.onclick = () => reviewInbox(item.id, 'discard')
      act.append(notes, sessions, drop)
      tr.append(title, source, act)
      tb.appendChild(tr)
    }
  }

  async function reviewInbox(id, dest) {
    const box = $('inbox-msg')
    try {
      if (dest === 'discard') {
        await api('POST', '/admin/inbox/discard', { id: id })
        msg(box, 'ok', 'Odrzucono.')
      } else {
        await api('POST', '/admin/inbox/accept', { id: id, dest: dest })
        msg(box, 'ok', dest === 'notes' ? 'W notatkach.' : 'W sesjach.')
      }
      await loadInbox()
    } catch (e) { msg(box, 'err', e.message) }
  }

  // ── tabs + settings subnav ──────────────────────────────────────────────
  const MAIN_TABS = DISTILL_FEATURE
    ? ['dash', 'status', 'engine', 'distill', 'clients', 'inbox', 'users', 'behaviour', 'settings', 'vault']
    : ['dash', 'status', 'engine', 'clients', 'inbox', 'users', 'behaviour', 'settings', 'vault']
  for (const b of document.querySelectorAll('#main-nav button[data-tab]')) {
    b.onclick = (ev) => {
      const btn = ev.currentTarget
      const tab = btn.getAttribute('data-tab')
      for (const o of document.querySelectorAll('#main-nav button[data-tab]')) {
        if (o === btn) o.setAttribute('aria-current', 'true')
        else o.removeAttribute('aria-current')
      }
      for (const s of MAIN_TABS) {
        const el = $('tab-' + s)
        if (el) el.classList.toggle('hidden', s !== tab)
      }
      if (tab === 'distill') loadDistill().catch(() => {})
      if (tab === 'inbox') loadInbox().catch((e) => msg($('inbox-msg'), 'err', e.message))
    }
  }
  for (const b of document.querySelectorAll('#settings-subnav button[data-settings]')) {
    b.onclick = (ev) => {
      const btn = ev.currentTarget
      const id = btn.getAttribute('data-settings')
      for (const o of document.querySelectorAll('#settings-subnav button[data-settings]')) {
        if (o === btn) o.setAttribute('aria-current', 'true')
        else o.removeAttribute('aria-current')
      }
      for (const pane of ['appearance', 'language', 'interface']) {
        $('settings-' + pane).classList.toggle('hidden', pane !== id)
      }
    }
  }
  const localeBar = $('locale-bar')
  if (localeBar) {
    localeBar.addEventListener('click', (ev) => {
      const opt = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-locale')
      if (opt) applyLocale(opt)
    })
  }
  const densityBar = $('density-bar')
  if (densityBar) {
    densityBar.addEventListener('click', (ev) => {
      const opt = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-density')
      if (opt) applyDensity(opt)
    })
  }

  $('login-form').onsubmit = login
  $('logout').onclick = logout
  $('adduser').onclick = addUser
  $('save-behaviour').onclick = saveBehaviour
  $('refresh').onclick = loadStatus
  $('dash-refresh').onclick = loadDash
  $('save-engine').onclick = saveEngine
  $('probe-ollama').onclick = probeOllama
  $('reindex').onclick = reindex
  $('add').onclick = addToken
  $('inbox-refresh').onclick = () => loadInbox().catch((e) => msg($('inbox-msg'), 'err', e.message))
  $('claim').onclick = claim
  if (DISTILL_FEATURE) {
    if ($('distill-start')) $('distill-start').onclick = () => distillStart(false)
    if ($('distill-dry')) $('distill-dry').onclick = () => distillStart(true)
    if ($('distill-cancel')) $('distill-cancel').onclick = distillCancel
    if ($('distill-refresh')) $('distill-refresh').onclick = () => loadDistill().catch(() => {})
  }

  try {
    applyDensity(localStorage.getItem('pomnia-ui-density') || 'comfortable')
  } catch (e) { applyDensity('comfortable') }
  applyLocale(locale)
  paintPlainHttpWarn()
  void restore()
})()
</script>
<script>${themeScript()}${brandSkyScript()}</script>
</body>
</html>
`
}
