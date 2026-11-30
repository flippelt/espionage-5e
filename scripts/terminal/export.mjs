/**
 * Export a device to the Immersive Terminal for RPGs.
 *
 * Device actors (`flags.espionage-5e.deviceCaliber` or `operatingSystem`) get an "Export to Terminal" header control
 * (GM only). The GM picks a journal: each text page becomes a file of the terminal, and pages marked locked are
 * protected by the device — its caliber and Bypass DC, the running firewall that reacts to the Bypass action (its save
 * DC; a running tracer makes a failed save trace the hacker), and a login when a password firewall runs.
 * The export copies a link that opens the terminal with that scenario, or downloads its JSON for the scenario forge.
 *
 * Data read from the actor (written by a content module):
 *   actor   flags.espionage-5e.deviceCaliber, flags.espionage-5e.bypassDC [DC at caliber 1…5]
 *   items   running firewalls (fwl programs, prepared): flags.espionage-5e.firewall { triggers, save, saveDC,
 *           bypassDC, bypassBonus, afterSave, login }
 * Choices are remembered: actor flags terminalJournal / terminalTheme / terminalPassword, page flag terminalLocked.
 */

import { MODULE_ID } from "../config/hacking.mjs";
import {
  DEFAULT_TERMINAL_URL, TERMINAL_THEMES, buildTerminalBundle, deviceSecurity, htmlToMarkdown, slugify, terminalLink
} from "./bundle.mjs";

const ACTION = "espionage5eExportTerminal";
const FIREWALL = "fwl";
const open = new Set();

export function configureTerminalExport() {
  game.settings.register(MODULE_ID, "terminalUrl", {
    name: "ESPIONAGE5E.Terminal.Settings.Url.Name",
    hint: "ESPIONAGE5E.Terminal.Settings.Url.Hint",
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_TERMINAL_URL
  });

  Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
    const actor = app.document;
    if ( !game.user.isGM || !isDevice(actor) ) return;
    // dnd5e sheets run a control's onClick (application-v2-mixin _getHeaderControlContextEntries).
    controls.push({
      icon: "fa-solid fa-terminal",
      label: "ESPIONAGE5E.Terminal.Export",
      action: ACTION,
      visible: true,
      onClick: () => exportDevice(actor)
    });
  });
}

function isDevice(actor) {
  return !!(actor?.getFlag?.(MODULE_ID, "deviceCaliber") || actor?.getFlag?.(MODULE_ID, "operatingSystem"));
}

/* -------------------------------------------- */
/*  Reading the device                          */
/* -------------------------------------------- */

/**
 * The device's terminal security.
 * @param {Actor5e} actor
 */
export function securityOf(actor) {
  const caliber = Number(actor.getFlag(MODULE_ID, "deviceCaliber")) || 1;
  const firewalls = actor.items
    .filter(i => (i.type === "spell") && (i.system.school === FIREWALL) && (i.system.prepared > 0)
      && i.getFlag(MODULE_ID, "firewall"))
    .map(i => ({ name: i.name, caliber: Number(i.system.level) || caliber, flags: i.getFlag(MODULE_ID, "firewall") }));
  return deviceSecurity({ caliber, bypassDC: actor.getFlag(MODULE_ID, "bypassDC") ?? [], firewalls });
}

function textPages(journal) {
  return journal ? journal.pages.contents.filter(p => p.type === "text").sort((a, b) => a.sort - b.sort) : [];
}

/* -------------------------------------------- */
/*  Dialog                                      */
/* -------------------------------------------- */

/**
 * Open the export dialog for a device.
 * @param {Actor5e} actor
 */
export async function exportDevice(actor) {
  if ( open.has(actor.uuid) ) return;
  open.add(actor.uuid);
  try {
    await runDialog(actor);
  } finally {
    open.delete(actor.uuid);
  }
}

async function runDialog(actor) {
  const security = securityOf(actor);
  const journals = game.journal.contents.filter(j => j.isOwner).sort((a, b) => a.name.localeCompare(b.name));
  const saved = actor.getFlag(MODULE_ID, "terminalJournal");
  const theme = actor.getFlag(MODULE_ID, "terminalTheme") ?? "ibm";
  const password = actor.getFlag(MODULE_ID, "terminalPassword") ?? "";
  const esc = foundry.utils.escapeHTML ?? (s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`));
  const i18n = k => game.i18n.localize(`ESPIONAGE5E.Terminal.${k}`);

  const journalOptions = [`<option value="">${i18n("NoJournal")}</option>`]
    .concat(journals.map(j => `<option value="${j.uuid}" ${j.uuid === saved ? "selected" : ""}>${esc(j.name)}</option>`));
  const themeOptions = TERMINAL_THEMES.map(t => `<option value="${t}" ${t === theme ? "selected" : ""}>${t}</option>`);

  const content = `
    <p class="hint">${esc(summary(security))}</p>
    <div class="form-group"><label>${i18n("Journal")}</label>
      <select name="journal">${journalOptions.join("")}</select></div>
    <div class="form-group"><label>${i18n("Theme")}</label>
      <select name="theme">${themeOptions.join("")}</select></div>
    ${security.login ? `<div class="form-group"><label>${i18n("Password")}</label>
      <input type="text" name="password" value="${esc(password)}"></div>
      <p class="hint">${i18n("PasswordHint")}</p>` : ""}
    <fieldset><legend>${i18n("Files")}</legend><div data-pages></div>
      <p class="hint">${i18n("FilesHint")}</p></fieldset>`;

  const renderPages = (root, uuid) => {
    const box = root.querySelector("[data-pages]");
    const pages = textPages(uuid ? fromUuidSync(uuid) : null);
    box.innerHTML = pages.length
      ? pages.map(p => `<label class="checkbox"><input type="checkbox" name="locked" value="${p.id}"
          ${p.getFlag(MODULE_ID, "terminalLocked") ? "checked" : ""}> 🔒 ${esc(p.name)} → ${slugify(p.name)}.md</label>`).join("<br>")
      : `<p class="hint">${i18n("NoPages")}</p>`;
  };

  const read = form => ({
    journal: form.elements.journal.value,
    theme: form.elements.theme.value,
    password: form.elements.password?.value ?? "",
    locked: new Set(Array.from(form.querySelectorAll("input[name=locked]:checked"), i => i.value))
  });

  const { DialogV2 } = foundry.applications.api;
  const result = await DialogV2.wait({
    window: { title: game.i18n.format("ESPIONAGE5E.Terminal.Title", { device: actor.name }), icon: "fa-solid fa-terminal" },
    position: { width: 520 },
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      if ( !root ) return;
      const select = root.querySelector("select[name=journal]");
      renderPages(root, select.value);
      select.addEventListener("change", () => renderPages(root, select.value));
    },
    buttons: [
      { action: "link", label: i18n("CopyLink"), icon: "fa-solid fa-link", default: true,
        callback: (event, button) => ({ mode: "link", ...read(button.form) }) },
      { action: "json", label: i18n("Download"), icon: "fa-solid fa-file-arrow-down",
        callback: (event, button) => ({ mode: "json", ...read(button.form) }) },
      { action: "cancel", label: game.i18n.localize("Cancel"), icon: "fa-solid fa-xmark" }
    ]
  });
  if ( !result?.mode ) return;

  const journal = result.journal ? fromUuidSync(result.journal) : null;
  const pages = textPages(journal);
  await remember(actor, pages, result);

  const bundle = buildTerminalBundle({
    name: actor.name,
    theme: result.theme,
    security,
    password: result.password,
    labels: { crack: i18n("Label.Crack"), check: i18n("Label.Check"), save: i18n("Label.Save") },
    pages: pages.map(p => ({ name: p.name, markdown: htmlToMarkdown(p.text?.content ?? ""), locked: result.locked.has(p.id) }))
  });

  if ( result.mode === "json" ) {
    const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
    save(JSON.stringify(bundle, null, 2), "application/json", `${bundle.id}.json`);
    return;
  }
  const link = terminalLink(game.settings.get(MODULE_ID, "terminalUrl"), bundle);
  await game.clipboard.copyPlainText(link);
  ui.notifications.info(game.i18n.format("ESPIONAGE5E.Terminal.Copied", { device: actor.name, files: pages.length }));
  if ( link.length > 32000 ) ui.notifications.warn("ESPIONAGE5E.Terminal.LongLink", { localize: true });
}

function summary(security) {
  const parts = [game.i18n.format("ESPIONAGE5E.Terminal.Summary.Caliber", { caliber: security.caliber })];
  parts.push(security.bypassDC
    ? game.i18n.format("ESPIONAGE5E.Terminal.Summary.Bypass", { dc: security.bypassDC })
    : game.i18n.localize("ESPIONAGE5E.Terminal.Summary.NoBypass"));
  if ( security.firewall ) {
    parts.push(game.i18n.format(`ESPIONAGE5E.Terminal.Summary.${security.effect === "trace" ? "FirewallTrace" : "Firewall"}`,
      { name: security.firewall.name, dc: security.firewall.saveDC }));
  }
  if ( security.login ) parts.push(game.i18n.localize("ESPIONAGE5E.Terminal.Summary.Login"));
  return parts.join(" · ");
}

async function remember(actor, pages, result) {
  await actor.update({
    [`flags.${MODULE_ID}.terminalJournal`]: result.journal || null,
    [`flags.${MODULE_ID}.terminalTheme`]: result.theme,
    ...(result.password ? { [`flags.${MODULE_ID}.terminalPassword`]: result.password } : {})
  });
  const updates = pages
    .filter(p => !!p.getFlag(MODULE_ID, "terminalLocked") !== result.locked.has(p.id))
    .map(p => ({ _id: p.id, [`flags.${MODULE_ID}.terminalLocked`]: result.locked.has(p.id) }));
  if ( updates.length && pages[0]?.parent?.isOwner ) await pages[0].parent.updateEmbeddedDocuments("JournalEntryPage", updates);
}
