import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTerminalBundle, deviceSecurity, encodeBundle, htmlToMarkdown, slugify, terminalLink
} from "../scripts/terminal/bundle.mjs";

const BYPASS = [13, 15, 17, 19, 21];
const SAVE = [10, 12, 15, 17, 20];
const authPolicy = { name: "Authorization Policy", caliber: 3, flags: { triggers: ["action"], save: true, saveDC: SAVE, bypassDC: BYPASS } };
const intrusion = { name: "Intrusion Prevention", caliber: 3, flags: { triggers: ["key", "scn"], save: true, saveDC: SAVE, bypassDC: BYPASS } };
const tracer = { name: "Tracer", caliber: 3, flags: { triggers: ["action", "tool"], afterSave: true, bypassDC: BYPASS } };
const vpn = { name: "VPN", caliber: 3, flags: { triggers: ["bypass"], bypassBonus: 5, bypassDC: BYPASS } };
const password = { name: "Password", caliber: 3, flags: { triggers: ["action", "tool"], login: true, bypassDC: BYPASS } };
const labels = { crack: "Intelligence (Bypass)", check: "Intelligence (Infotech)", save: "Intelligence save" };

/** Mirror of rpgterm-engine parseFrontMatter (flat key: value; quotes force strings). */
function parseFrontMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if ( !m ) return { meta: {}, content: text.replace(/\n+$/, "") };
  const meta = {};
  for ( const line of m[1].split("\n") ) {
    const i = line.indexOf(":");
    const key = line.slice(0, i).trim();
    const raw = line.slice(i + 1).trim();
    meta[key] = /^".*"$/.test(raw) ? raw.slice(1, -1) : raw === "true" ? true : raw === "false" ? false
      : /^-?\d+$/.test(raw) ? parseInt(raw, 10) : raw;
  }
  return { meta, content: m[2].replace(/\n+$/, "") };
}

test("slugify", () => {
  assert.equal(slugify("Relatório: Operação Ômega!"), "relatorio-operacao-omega");
  assert.equal(slugify("***"), "file");
});

test("htmlToMarkdown keeps structure and enricher labels", () => {
  const md = htmlToMarkdown(
    "<h2>Target</h2><p>Meet at <strong>dock 9</strong>, see @UUID[JournalEntry.abc]{the map} &amp; roll [[/r 1d6]].</p>"
    + "<ul><li>Alpha</li><li>Beta</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>");
  assert.equal(md, "## Target\n\nMeet at **dock 9**, see the map & roll 1d6.\n\n- Alpha\n- Beta\n\n| A | B |\n| 1 | 2 |");
});

test("device with no firewall: device Bypass DC, no firewall", () => {
  const s = deviceSecurity({ caliber: 2, bypassDC: BYPASS });
  assert.deepEqual(s, { caliber: 2, bypassDC: 15, bypassBonus: 0, firewall: null, effect: null, login: false });
});

test("only firewalls triggered by the Bypass action guard the crack", () => {
  const s = deviceSecurity({ caliber: 3, bypassDC: BYPASS, firewalls: [intrusion, authPolicy] });
  assert.deepEqual(s.firewall, { name: "Authorization Policy", caliber: 3, saveDC: 15 });
  assert.equal(s.effect, "alert");
  assert.equal(deviceSecurity({ caliber: 3, firewalls: [intrusion] }).firewall, null);
});

test("tracer turns the effect into trace; VPN adds its bonus; password asks for a login", () => {
  const s = deviceSecurity({ caliber: 3, bypassDC: BYPASS, firewalls: [authPolicy, tracer, vpn, password] });
  assert.equal(s.effect, "trace");
  assert.equal(s.bypassDC, 22);
  assert.equal(s.login, true);
});

test("highest-caliber firewall sets the Bypass DC; missing data → null", () => {
  const strong = { ...authPolicy, caliber: 5 };
  assert.equal(deviceSecurity({ caliber: 2, bypassDC: BYPASS, firewalls: [strong] }).bypassDC, 21);
  assert.equal(deviceSecurity({ caliber: 2 }).bypassDC, null);
});

test("bundle: locked pages carry the device security as front-matter", () => {
  const security = deviceSecurity({ caliber: 3, bypassDC: BYPASS, firewalls: [authPolicy, tracer] });
  const bundle = buildTerminalBundle({
    name: "Embassy Server", theme: "cyberpunk", security, labels,
    pages: [{ name: "Readme", markdown: "Welcome." }, { name: "Dossier: Ômega", markdown: "# Secret", locked: true },
      { name: "Readme", markdown: "dup" }]
  });
  assert.equal(bundle.id, "foundry-embassy-server");
  assert.equal(bundle.theme, "cyberpunk");
  assert.equal(bundle.login, undefined);
  assert.deepEqual(Object.keys(bundle.files), ["/readme.md", "/dossier-omega.md", "/readme-2.md"]);
  assert.equal(bundle.files["/readme.md"], "Welcome.\n");
  const { meta, content } = parseFrontMatter(bundle.files["/dossier-omega.md"]);
  assert.equal(content, "# Secret");
  assert.deepEqual(meta, {
    locked: true, crackable: true, caliber: 3, crackDC: 17, crackLabel: labels.crack, checkDC: 17,
    checkLabel: labels.check, firewall: "Authorization Policy", saveDC: 15, saveLabel: labels.save, firewallEffect: "trace"
  });
});

test("bundle: login only with a login firewall and a password; unknown theme → ibm", () => {
  const security = deviceSecurity({ caliber: 1, bypassDC: BYPASS, firewalls: [password] });
  const b = buildTerminalBundle({ name: "Phone", theme: "nope", security, password: "1234", pages: [] });
  assert.deepEqual(b.login, { title: "Phone", password: "1234" });
  assert.equal(b.theme, "ibm");
  assert.equal(buildTerminalBundle({ name: "Phone", security, pages: [] }).login, undefined);
});

test("no Bypass data: locked file is crackable without a DC", () => {
  const b = buildTerminalBundle({ name: "X", security: deviceSecurity({ caliber: 1 }), pages: [{ name: "a", markdown: "", locked: true }] });
  const { meta } = parseFrontMatter(b.files["/a.md"]);
  assert.equal(meta.crackDC, undefined);
  assert.equal(meta.locked, true);
});

test("link encodes the bundle like rpgterm-engine (URL-safe base64 of UTF-8 JSON)", () => {
  const bundle = { name: "Ômega", files: { "/a.md": "olá" } };
  const token = encodeBundle(bundle);
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  const json = Buffer.from(token.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  assert.deepEqual(JSON.parse(json), bundle);
  assert.equal(terminalLink("https://example.org/term/?x=1#y", bundle), `https://example.org/term/?scenario64=${token}`);
});
