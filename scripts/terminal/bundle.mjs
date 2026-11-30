/**
 * Terminal bundles: turn a device (its caliber, running firewalls, and a journal) into a scenario for the Immersive
 * Terminal for RPGs (rpgterm-engine bundle format: scenario keys plus `files`, path → text with front-matter).
 *
 * Pure functions — no Foundry globals — so they can be unit-tested in Node (test/terminal-bundle.test.mjs).
 *
 * Every number comes from the actor's data (flags written by a content module); nothing here knows a rulebook's
 * tables. A device with no Bypass DC data still exports: its locked files are crackable without a DC.
 */

/** Skins the terminal ships with (rpgterm-engine THEME_REGISTRY). */
export const TERMINAL_THEMES = [
  "ibm", "alien", "bladerunner", "cyberpunk", "dataslate", "eclipse", "expanse", "fallout", "lancer", "paranoia", "wh40k"
];

export const DEFAULT_TERMINAL_URL = "https://flippelt.github.io/Immersive-Terminal-for-RPGs/";

/** Hacking program tags of the Bypass hacking action (see firewalls.mjs programTags). */
const BYPASS_TAGS = new Set(["action", "hka", "bypass"]);

/**
 * Lowercase ASCII slug for file and scenario ids.
 * @param {string} text
 * @returns {string}
 */
export function slugify(text) {
  const slug = String(text ?? "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "file";
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if ( code[0] === "#" ) {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/**
 * Convert a journal page's HTML into the terminal's Markdown (headings, paragraphs, lists, bold/italic, quotes,
 * rules, simple tables). Foundry enrichers keep only their label.
 * @param {string} html
 * @returns {string}
 */
export function htmlToMarkdown(html) {
  let s = String(html ?? "").replace(/\r\n?/g, "\n");
  // Foundry enrichers: @UUID[…]{Label} → Label, @UUID[…] → "", [[/roll 1d6]] → 1d6.
  s = s.replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@\w+\[[^\]]*\]/g, "");
  s = s.replace(/\[\[\/?\w*\s*([^\]]*)\]\](?:\{([^}]*)\})?/g, (m, body, label) => label ?? body.trim());
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/\n\s*/g, " ");
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, t) => `\n\n${"#".repeat(Number(n))} ${t.trim()}\n\n`);
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (m, t) => `\n- ${t.trim()}`);
  s = s.replace(/<\/?(ul|ol)[^>]*>/gi, "\n\n");
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (m, t) => `\n\n> ${t.replace(/<[^>]+>/g, "").trim()}\n\n`);
  s = s.replace(/<hr[^>]*>/gi, "\n\n---\n\n");
  s = s.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (m, row) => {
    const cells = [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => c[1].replace(/<[^>]+>/g, "").trim());
    return `\n| ${cells.join(" | ")} |`;
  });
  s = s.replace(/<\/?(table|thead|tbody|tfoot)[^>]*>/gi, "\n\n");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|section|figure)>/gi, "\n\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s.split("\n").map(l => l.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * A device's terminal security from its running firewalls.
 * @param {object} device
 * @param {number} device.caliber            Device caliber (1–5).
 * @param {number[]} [device.bypassDC]       Bypass DC by caliber [1…5] (device flag).
 * @param {object[]} [device.firewalls]      Running firewalls: { name, caliber, flags } (flags = firewall automation).
 * @returns {{ caliber: number, bypassDC: number|null, firewall: object|null, effect: string|null, login: boolean,
 *   bypassBonus: number }}
 */
export function deviceSecurity({ caliber, bypassDC = [], firewalls = [] }) {
  const cal = clampCaliber(caliber);
  const dcs = [bypassDC?.[cal - 1]];
  let bypassBonus = 0;
  let login = false;
  let trace = false;
  let firewall = null;
  for ( const fw of firewalls ) {
    const f = fw.flags ?? {};
    const fcal = clampCaliber(fw.caliber ?? cal);
    dcs.push(f.bypassDC?.[fcal - 1]);
    bypassBonus += Number(f.bypassBonus) || 0;
    if ( f.login ) login = true;
    if ( f.afterSave ) trace = true;
    const saveDC = Number(f.saveDC?.[fcal - 1]);
    const onBypass = (f.triggers ?? []).some(t => BYPASS_TAGS.has(t));
    if ( f.save && onBypass && saveDC && (!firewall || (saveDC > firewall.saveDC)) ) {
      firewall = { name: fw.name, caliber: fcal, saveDC };
    }
  }
  const base = Math.max(...dcs.map(Number).filter(n => Number.isFinite(n) && (n > 0)), -Infinity);
  return {
    caliber: cal,
    bypassDC: Number.isFinite(base) ? base + bypassBonus : null,
    bypassBonus,
    firewall,
    effect: firewall ? (trace ? "trace" : "alert") : null,
    login
  };
}

function clampCaliber(value) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 1;
}

function fmValue(value) {
  if ( typeof value === "boolean" || typeof value === "number" ) return String(value);
  return `"${String(value).replace(/[\r\n]+/g, " ")}"`;
}

function frontMatter(meta) {
  const lines = Object.entries(meta).filter(([, v]) => (v !== undefined) && (v !== null) && (v !== ""))
    .map(([k, v]) => `${k}: ${fmValue(v)}`);
  return lines.length ? `---\n${lines.join("\n")}\n---\n` : "";
}

/**
 * Build the terminal bundle for a device.
 * @param {object} options
 * @param {string} options.name                     Device (scenario) name.
 * @param {string} [options.theme]                  Terminal skin.
 * @param {ReturnType<typeof deviceSecurity>} options.security
 * @param {{ name: string, markdown: string, locked?: boolean }[]} options.pages
 * @param {string} [options.password]               Terminal login password (a login firewall is running).
 * @param {object} [options.labels]                 Roll labels: { crack, check, save }.
 * @returns {object}
 */
export function buildTerminalBundle({ name, theme = "ibm", security, pages = [], password = "", labels = {} }) {
  const files = {};
  const used = new Set();
  for ( const page of pages ) {
    let base = slugify(page.name);
    let path = `/${base}.md`;
    for ( let i = 2; used.has(path); i++ ) path = `/${base}-${i}.md`;
    used.add(path);
    const meta = page.locked ? {
      locked: true,
      crackable: true,
      caliber: security.caliber,
      crackDC: security.bypassDC ?? undefined,
      crackLabel: labels.crack,
      checkDC: security.firewall && security.bypassDC ? security.bypassDC : undefined,
      checkLabel: security.firewall ? labels.check : undefined,
      firewall: security.firewall?.name,
      saveDC: security.firewall?.saveDC,
      saveLabel: security.firewall ? labels.save : undefined,
      firewallEffect: security.firewall ? security.effect : undefined
    } : {};
    files[path] = `${frontMatter(meta)}${page.markdown ?? ""}\n`;
  }
  const bundle = {
    id: `foundry-${slugify(name)}`,
    name: String(name ?? "Device"),
    theme: TERMINAL_THEMES.includes(theme) ? theme : "ibm",
    header: String(name ?? "Device").toUpperCase()
  };
  if ( security.login && password ) bundle.login = { title: String(name ?? "Device"), password: String(password) };
  bundle.files = files;
  return bundle;
}

/**
 * URL-safe base64 of the bundle JSON (same encoding as rpgterm-engine encodeBundle).
 * @param {object} bundle
 * @returns {string}
 */
export function encodeBundle(bundle) {
  const bytes = new TextEncoder().encode(JSON.stringify(bundle));
  let bin = "";
  for ( const b of bytes ) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Link that opens the bundle in the terminal.
 * @param {string} baseUrl
 * @param {object} bundle
 * @returns {string}
 */
export function terminalLink(baseUrl, bundle) {
  const url = new URL(baseUrl || DEFAULT_TERMINAL_URL);
  url.search = "";
  url.hash = "";
  return `${url.toString()}?scenario64=${encodeBundle(bundle)}`;
}
