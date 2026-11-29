/**
 * Firewalls: triggers and executable slots.
 *
 * A firewall is a program (spell of the `fwl` school) installed on a device actor. What it reacts to and what it does
 * is data on the firewall item, `flags.espionage-5e.firewall`:
 *
 *   triggers   tags of the program use that trigger it: "action" (any hacking action), "tool" (any hacking tool),
 *              "attack" (the hacking Attack action), a tool type (e.g. "spy"), or a program identifier (e.g. "bypass")
 *   save       true: the hacker makes an Intelligence saving throw against the firewall's save DC
 *   check      a skill key: the hacker makes that check against the firewall's Armor Class
 *   damage     a formula: coding damage to the hacker's device on a failed save
 *   afterSave  true: only listed when another triggered firewall calls for a save (e.g. a tracer)
 *   note       what happens, shown on the card
 *   saveDC     [DC at caliber 1, …, 5];  ac: [AC at caliber 1, …, 5]
 *
 * A firewall's caliber is its spell level, and it runs while prepared. Programs flagged
 * `flags.espionage-5e.firewallSaveAdvantage` on the device (e.g. a rogue firewall the hacker installed) give the hacker
 * advantage on those saves.
 *
 * - Triggers: when a hacking program is used with device tokens targeted, the GM gets a whispered card listing each
 *   running firewall it triggers, with roll request links for the saves and checks (firewalls stay hidden from the
 *   players until the GM requests the roll).
 * - Install: a firewall dropped onto a device actor (`flags.espionage-5e.deviceCaliber`) runs at the device's caliber.
 * - Executable slots: on a device actor, the slots left at its caliber are its slots minus the running programs; the GM
 *   is warned when more programs run than it has slots.
 */

import { MODULE_ID } from "../config/hacking.mjs";

const SOCKET = `module.${MODULE_ID}`;
const ACTION = "hka";
const FIREWALL = "fwl";

export function configureFirewalls() {
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, data => {
      if ( (data?.type === "firewalls") && game.users.activeGM?.isSelf ) postFirewallCard(data);
    });
  });

  // Triggers: report firewalls on the targeted devices to the GM.
  Hooks.on("dnd5e.postUseActivity", activity => {
    const item = activity?.item;
    if ( (item?.type !== "spell") || !item.system.school || (item.system.school === FIREWALL) ) return;
    if ( !(item.system.school in CONFIG.DND5E.spellSchools) ) return;
    const targets = Array.from(game.user.targets ?? []).map(t => t.actor?.uuid).filter(u => u);
    if ( !targets.length ) return;
    const data = { type: "firewalls", item: item.uuid, activity: activity.id, targets };
    if ( game.users.activeGM?.isSelf ) postFirewallCard(data);
    else game.socket.emit(SOCKET, data);
  });

  // Install: a firewall dropped onto a device runs at the device's caliber.
  Hooks.on("preCreateItem", item => {
    const caliber = Number(item.parent?.getFlag?.(MODULE_ID, "deviceCaliber"));
    if ( !caliber || (item.type !== "spell") || (item.system.school !== FIREWALL) ) return;
    item.updateSource({ "system.level": caliber, "system.prepared": 1 });
  });

  // Executable slots on devices.
  const onProgramChange = (item, options, userId) => {
    if ( (userId === game.user.id) && (item.type === "spell") ) updateDeviceSlots(item.parent);
  };
  Hooks.on("createItem", (item, options, userId) => onProgramChange(item, options, userId));
  Hooks.on("deleteItem", (item, options, userId) => onProgramChange(item, options, userId));
  Hooks.on("updateItem", (item, changes, options, userId) => {
    if ( foundry.utils.hasProperty(changes, "system.prepared") || foundry.utils.hasProperty(changes, "system.level") ) {
      onProgramChange(item, options, userId);
    }
  });
}

/* -------------------------------------------- */
/*  Triggers                                    */
/* -------------------------------------------- */

/**
 * Tags describing a program use, matched against firewall triggers.
 * @param {Item5e} item
 * @param {Activity} activity
 * @returns {Set<string>}
 */
function programTags(item, activity) {
  const school = item.system.school;
  const tags = new Set([school, item.system.identifier]);
  tags.add(school === ACTION ? "action" : "tool");
  if ( (school === ACTION) && (activity?.type === "attack") ) tags.add("attack");
  return tags;
}

/**
 * Whisper the GM the firewalls a program use triggers on each targeted device.
 * @param {{ item: string, activity: string, targets: string[] }} data
 */
async function postFirewallCard(data) {
  const item = fromUuidSync(data.item, { strict: false });
  if ( !item ) return;
  const activity = item.system.activities?.get(data.activity);
  const tags = programTags(item, activity);
  const hacker = item.actor?.name ?? item.name;
  const sections = [];
  for ( const uuid of data.targets ) {
    const device = fromUuidSync(uuid, { strict: false });
    const section = device ? deviceSection(device, tags) : null;
    if ( section ) sections.push(section);
  }
  if ( !sections.length ) return;
  const title = game.i18n.format("ESPIONAGE5E.Firewall.Card", { hacker, program: item.name });
  await ChatMessage.implementation.create({
    content: `<div class="espionage5e-firewalls"><p><strong>${title}</strong></p>${sections.join("")}</div>`,
    whisper: game.users.filter(u => u.isGM).map(u => u.id),
    speaker: { alias: game.i18n.localize("ESPIONAGE5E.Firewall.Speaker") }
  });
}

/**
 * The card section for one device, or null when none of its firewalls trigger.
 * @param {Actor5e} device
 * @param {Set<string>} tags
 * @returns {string|null}
 */
function deviceSection(device, tags) {
  const running = device.items.filter(i => (i.type === "spell") && (i.system.school === FIREWALL)
    && (i.system.prepared > 0) && i.getFlag(MODULE_ID, "firewall"));
  const triggered = running.filter(i => (i.getFlag(MODULE_ID, "firewall").triggers ?? []).some(t => tags.has(t)));
  const anySave = triggered.some(i => i.getFlag(MODULE_ID, "firewall").save);
  const shown = triggered.filter(i => !i.getFlag(MODULE_ID, "firewall").afterSave || anySave);
  if ( !shown.length ) return null;
  const advantage = device.items.some(i => i.getFlag(MODULE_ID, "firewallSaveAdvantage"));
  const lines = shown.map(i => firewallLine(i, advantage));
  return `<p>${game.i18n.format("ESPIONAGE5E.Firewall.Device", { device: device.name })}</p><ul>${lines.join("")}</ul>`;
}

/**
 * One firewall's line: its rolls and what happens.
 * @param {Item5e} firewall
 * @param {boolean} advantage  The hacker has advantage on the save.
 * @returns {string}
 */
function firewallLine(firewall, advantage) {
  const fw = firewall.getFlag(MODULE_ID, "firewall");
  const caliber = Math.clamp(Number(firewall.system.level) || 1, 1, 5);
  const parts = [`<strong>${firewall.name}</strong> (${game.i18n.format("ESPIONAGE5E.Firewall.Caliber", { caliber })})`];
  const dc = fw.saveDC?.[caliber - 1];
  if ( fw.save && dc ) {
    parts.push(`[[/save ability=int dc=${dc}]]`);
    if ( advantage ) parts.push(game.i18n.localize("ESPIONAGE5E.Firewall.Advantage"));
  }
  const ac = fw.ac?.[caliber - 1];
  if ( fw.check && ac ) parts.push(`[[/check skill=${fw.check} dc=${ac}]]`);
  if ( fw.damage ) parts.push(game.i18n.format("ESPIONAGE5E.Firewall.Damage", { damage: `[[/damage ${fw.damage} type=coding]]` }));
  if ( fw.note ) parts.push(`— ${fw.note}`);
  return `<li>${parts.join(" ")}</li>`;
}

/* -------------------------------------------- */
/*  Executable slots                            */
/* -------------------------------------------- */

/**
 * Set a device's free executable slots to its slots minus its running programs.
 * @param {Actor5e} actor
 */
async function updateDeviceSlots(actor) {
  const caliber = Number(actor?.getFlag?.(MODULE_ID, "deviceCaliber"));
  if ( !caliber ) return;
  const key = `spell${caliber}`;
  const slot = actor.system.spells?.[key];
  if ( !slot?.max ) return;
  const running = actor.items.filter(i => (i.type === "spell") && (i.system.school !== ACTION)
    && (i.system.level > 0) && (i.system.prepared > 0)).length;
  if ( running > slot.max ) {
    ui.notifications.warn(game.i18n.format("ESPIONAGE5E.Firewall.SlotsFull", { device: actor.name, running, slots: slot.max }));
  }
  const value = Math.max(0, slot.max - running);
  if ( slot.value !== value ) await actor.update({ [`system.spells.${key}.value`]: value });
}
