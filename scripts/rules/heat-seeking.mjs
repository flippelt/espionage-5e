/**
 * Heat-seeking missiles.
 *
 * "When you make ranged attacks against a target that is Large or bigger and has a source of heat […], that attack has
 * advantage and gains the guided property."
 *
 * - `flags.dnd5e.heatSeeking` (boolean): the actor's launchers fire heat-seeking missiles (set by the gadget's effect,
 *   which applies while the gadget is equipped — equip it while it's loaded; on a vehicle, equip it in the vehicle's
 *   inventory).
 *
 * A ranged weapon attack made with a missile or rocket launcher (any weapon named launcher, rocket or missile, except
 * grenade launchers) against targets that are all Large or bigger opens its roll dialog with advantage. Whether the
 * target has a heat source is the attacker's call: switch the dialog to Normal when it doesn't. The guided property
 * (target as if at short range) is already how dnd5e treats range, so nothing changes there.
 */

const RANGED = "rwak";
const LAUNCHER = /\b(launchers?|rockets?|missiles?)\b/i;
const NOT_A_MISSILE = /\bgrenade launchers?\b/i;
const MIN_SIZE = "lg";

export function configureHeatSeeking() {
  CONFIG.DND5E.characterFlags.heatSeeking = {
    name: "ESPIONAGE5E.Flags.HeatSeeking",
    hint: "ESPIONAGE5E.Flags.HeatSeekingHint",
    section: "DND5E.Feats",
    type: Boolean
  };

  Hooks.on("dnd5e.preRollAttackV2", (config, dialog, message) => {
    const activity = config.subject;
    if ( activity?.getActionType?.(config.attackMode) !== RANGED ) return;
    if ( !activity.actor?.getFlag("dnd5e", "heatSeeking") || !firesMissiles(activity.item) ) return;
    const targets = (message?.data?.system?.targets ?? [])
      .map(t => fromUuidSync(t.actor, { strict: false }))
      .filter(a => a);
    if ( targets.length && targets.every(isLargeOrBigger) ) config.advantage = true;
  });
}

/**
 * Does this weapon fire missiles or rockets?
 * @param {Item5e} item
 * @returns {boolean}
 */
function firesMissiles(item) {
  const name = item?.name ?? "";
  return LAUNCHER.test(name) && !NOT_A_MISSILE.test(name);
}

/**
 * Is the actor Large or bigger?
 * @param {Actor5e} actor
 * @returns {boolean}
 */
function isLargeOrBigger(actor) {
  const sizes = Object.keys(CONFIG.DND5E.actorSizes);
  const size = sizes.indexOf(actor.system.traits?.size);
  return size >= sizes.indexOf(MIN_SIZE);
}
