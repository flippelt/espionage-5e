/**
 * Connecting to a device.
 *
 * "In order to deploy a hacking tool or use your hacking actions you need to maintain a connection with the target
 * device." A wireless connection reaches another device within 20 feet; a wired connection needs a cable between the
 * devices; an internet connection reaches a device anywhere once its address is identified. If the connection is
 * lost, the action fails and persistent hacking tools stop.
 *
 * Statuses on the device's token (token HUD) say how it can be reached:
 * - `wired` (Wired Connection): a cable connects it to the hacker's device.
 * - `online` (Online): it's on the internet and its address has been identified.
 * - `noWireless` (No Wireless): it has no wireless hardware.
 * Otherwise it's reached wirelessly, within 20 feet of the hacker's token.
 *
 * - Using a program (any hacking action or tool) with an unreachable device targeted is cancelled, with a warning.
 * - Devices reached wirelessly are remembered on the hacker (`flags.espionage-5e.connections`); when a token moves and
 *   a hacker ends up more than 20 feet from one, the GM's client posts that the connection is lost (to the GM and the
 *   hacker's owners) and forgets it.
 *
 * Devices are actors flagged `flags.espionage-5e.deviceCaliber` or `operatingSystem`, or with the custom creature type
 * Device or Firewall. Without a token for the hacker on the scene, nothing is checked.
 */

import { MODULE_ID } from "../config/hacking.mjs";

const WIRELESS_RANGE = 20;
const FIREWALL = "fwl";
const ICONS = `modules/${MODULE_ID}/icons`;

export function configureConnections() {
  // Before dnd5e builds CONFIG.statusEffects (i18nInit), so they show on the token HUD like its own statuses.
  Object.assign(CONFIG.DND5E.statusEffects, {
    wired: { name: "ESPIONAGE5E.Connection.Wired", img: `${ICONS}/wired.svg` },
    online: { name: "ESPIONAGE5E.Connection.Online", img: `${ICONS}/online.svg` },
    noWireless: { name: "ESPIONAGE5E.Connection.NoWireless", img: `${ICONS}/no-wireless.svg` }
  });

  Hooks.on("dnd5e.preUseActivity", activity => {
    if ( !isProgram(activity?.item) ) return;
    const hacker = actorToken(activity.actor);
    if ( !hacker ) return;
    const devices = Array.from(game.user.targets ?? []).filter(t => isDevice(t.actor));
    if ( !devices.length ) return;
    const unreachable = [];
    const wireless = [];
    for ( const device of devices ) {
      const how = connection(hacker.document, device.document);
      if ( !how ) unreachable.push(device.name);
      else if ( how === "wireless" ) wireless.push(device.document);
    }
    if ( unreachable.length ) {
      ui.notifications.warn(game.i18n.format("ESPIONAGE5E.Connection.Unreachable", {
        devices: unreachable.join(", "), range: WIRELESS_RANGE
      }));
      return false;
    }
    if ( wireless.length ) remember(activity.actor, wireless);
  });

  // Lost connections: checked by the GM's client, which can update any hacker.
  Hooks.on("updateToken", (token, changes) => {
    if ( !("x" in changes) && !("y" in changes) ) return;
    if ( !game.users.activeGM?.isSelf || (token.parent !== canvas.scene) ) return;
    for ( const hacker of canvas.scene.tokens ) {
      const connections = hacker.actor?.getFlag(MODULE_ID, "connections");
      if ( connections?.length ) checkConnections(hacker, connections);
    }
  });
}

/* -------------------------------------------- */

/**
 * Is this item a program (a hacking action or tool, not a firewall)?
 * @param {Item5e} item
 * @returns {boolean}
 */
function isProgram(item) {
  const school = item?.system?.school;
  return (item?.type === "spell") && !!school && (school !== FIREWALL) && (school in CONFIG.DND5E.spellSchools);
}

/**
 * Is this actor a device (operating system or firewall)?
 * @param {Actor5e} actor
 * @returns {boolean}
 */
function isDevice(actor) {
  if ( !actor ) return false;
  if ( actor.getFlag(MODULE_ID, "deviceCaliber") || actor.getFlag(MODULE_ID, "operatingSystem") ) return true;
  return ["device", "firewall"].includes(actor.system.details?.type?.custom?.toLowerCase?.());
}

/**
 * The actor's token on the current scene.
 * @param {Actor5e} actor
 * @returns {Token|null}
 */
function actorToken(actor) {
  if ( !actor ) return null;
  if ( actor.isToken ) return (actor.token?.parent === canvas.scene) ? actor.token.object : null;
  return actor.getActiveTokens(false, false)[0] ?? null;
}

/**
 * How the hacker reaches the device: "online", "wired", "wireless", or null when it can't.
 * @param {TokenDocument} hacker
 * @param {TokenDocument} device
 * @returns {string|null}
 */
function connection(hacker, device) {
  const statuses = device.actor?.statuses ?? new Set();
  if ( statuses.has("online") ) return "online";
  if ( statuses.has("wired") ) return "wired";
  if ( statuses.has("noWireless") ) return null;
  return distance(hacker, device) <= WIRELESS_RANGE ? "wireless" : null;
}

/**
 * Distance between two tokens' centers, in scene units.
 * @param {TokenDocument} a
 * @param {TokenDocument} b
 * @returns {number}
 */
function distance(a, b) {
  const size = canvas.grid.size;
  const center = t => ({ x: t.x + ((t.width * size) / 2), y: t.y + ((t.height * size) / 2) });
  return canvas.grid.measurePath([center(a), center(b)]).distance;
}

/**
 * Remember the devices a hacker reached wirelessly.
 * @param {Actor5e} actor
 * @param {TokenDocument[]} devices
 */
function remember(actor, devices) {
  if ( !actor.isOwner ) return;
  const connections = new Map((actor.getFlag(MODULE_ID, "connections") ?? []).map(c => [c.token, c]));
  for ( const d of devices ) connections.set(d.uuid, { token: d.uuid, name: d.name });
  actor.setFlag(MODULE_ID, "connections", Array.from(connections.values()));
}

/**
 * Report and forget the wireless connections a hacker has lost.
 * @param {TokenDocument} hacker
 * @param {{ token: string, name: string }[]} connections
 */
async function checkConnections(hacker, connections) {
  const kept = [];
  const lost = [];
  for ( const c of connections ) {
    const device = fromUuidSync(c.token, { strict: false });
    if ( !device || (device.parent !== hacker.parent) ) continue;
    if ( connection(hacker, device) ) kept.push(c);
    else lost.push(device.name);
  }
  if ( kept.length === connections.length ) return;
  await hacker.actor.setFlag(MODULE_ID, "connections", kept);
  if ( !lost.length ) return;
  const owners = game.users.filter(u => u.isGM || hacker.actor.testUserPermission(u, "OWNER")).map(u => u.id);
  await ChatMessage.implementation.create({
    content: `<p>${game.i18n.format("ESPIONAGE5E.Connection.Lost", { hacker: hacker.name, devices: lost.join(", "), range: WIRELESS_RANGE })}</p>`,
    whisper: owners,
    speaker: { alias: game.i18n.localize("ESPIONAGE5E.Connection.Speaker") }
  });
}
