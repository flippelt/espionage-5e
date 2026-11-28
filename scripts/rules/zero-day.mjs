/**
 * Zero-day vulnerability.
 *
 * "Hacking attacks you make against other operating systems deal damage as if the OS had a vulnerability to coding
 * damage." Vulnerability depends on who attacks, so it can't be a trait on the target; instead:
 *
 * - `flags.dnd5e.hackingZeroDay` (boolean, on the attacker): damage rolls of their programs carry a `zeroDay`
 *   damage property.
 * - `flags.espionage-5e.operatingSystem` (boolean, on the target actor): marks a device operating system.
 *
 * When damage is calculated against an operating system (both the damage tray preview and the application), coding
 * damage carrying the property is doubled. A target already vulnerable to coding damage isn't affected
 * (vulnerability doesn't stack). The property travels with the roll, so no chat message lookup is needed.
 */

import { MODULE_ID } from "../config/hacking.mjs";

const CODING = "coding";
const PROPERTY = "zeroDay";

export function configureZeroDay() {
  CONFIG.DND5E.characterFlags.hackingZeroDay = {
    name: "ESPIONAGE5E.Flags.HackingZeroDay",
    hint: "ESPIONAGE5E.Flags.HackingZeroDayHint",
    section: "DND5E.Feats",
    type: Boolean
  };
  // Label for the damage property (not offered on any item type).
  CONFIG.DND5E.itemProperties[PROPERTY] = { label: "ESPIONAGE5E.Property.ZeroDay" };

  // Mark the damage of programs (hacking actions and tools) rolled by an actor with Zero-day.
  Hooks.on("dnd5e.preRollDamageV2", config => {
    const activity = config.subject;
    if ( (activity?.item?.type !== "spell") || !activity.actor?.getFlag("dnd5e", "hackingZeroDay") ) return;
    for ( const roll of config.rolls ?? [] ) {
      roll.options ??= {};
      const properties = new Set(roll.options.properties ?? []);
      properties.add(PROPERTY);
      roll.options.properties = Array.from(properties);
    }
  });

  Hooks.on("dnd5e.preCalculateDamage", (actor, damages) => {
    if ( !actor?.getFlag(MODULE_ID, "operatingSystem") ) return;
    if ( actor.system.traits?.dv?.value?.has?.(CODING) ) return;
    for ( const d of damages ) {
      if ( (d.type === CODING) && d.properties?.has?.(PROPERTY) ) d.value *= 2;
    }
  });
}
