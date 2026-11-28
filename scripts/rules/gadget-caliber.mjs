/**
 * Gadgets at higher calibers.
 *
 * "When you requisition a gadget using a slot that is higher in caliber than the gadget, the gadget assumes a higher
 * caliber for that mission." A gadget's caliber is its item rarity (shown as Caliber 1–5), so raising it on the item
 * sheet scales the gadget:
 *
 * - `flags.espionage-5e.baseCaliber` (number, on the gadget): the caliber the gadget is printed at.
 * - When the caliber changes, dnd5e's own item scaling (`flags.dnd5e.scaling`, the mechanism behind spells cast at
 *   higher levels) is set to the number of calibers above the printed one. Damage parts with scaling gain dice, and
 *   formulas (save DCs, area sizes, durations, uses) read it as `@scaling.increase`.
 * - Effects with `flags.espionage-5e.caliberValues` (one value per caliber, 1–5) get every change value rewritten
 *   (e.g. Armor +1/+2/+3), since Active Effect values can't read the item's roll data.
 *
 * A caliber below the printed one counts as the printed caliber.
 */

import { MODULE_ID } from "../config/hacking.mjs";

const CALIBER = { common: 1, uncommon: 2, rare: 3, veryRare: 4, legendary: 5 };

export function configureGadgetCalibers() {
  // A gadget created at a caliber other than its printed one (e.g. a copy of a raised gadget).
  Hooks.on("preCreateItem", item => {
    const caliber = gadgetCaliber(item, item.system.rarity);
    if ( !caliber ) return;
    const update = { "flags.dnd5e.scaling": caliber.scaling };
    const effects = effectUpdates(item, caliber.value);
    if ( effects.length ) {
      update.effects = item.toObject().effects.map(e => {
        const changed = effects.find(u => u._id === e._id);
        return changed ? foundry.utils.mergeObject(e, changed, { performDeletions: false }) : e;
      });
    }
    item.updateSource(update);
  });

  Hooks.on("preUpdateItem", (item, changes) => {
    const rarity = foundry.utils.getProperty(changes, "system.rarity");
    if ( rarity === undefined ) return;
    const caliber = gadgetCaliber(item, rarity);
    if ( caliber ) foundry.utils.setProperty(changes, "flags.dnd5e.scaling", caliber.scaling);
  });

  // Effect values are embedded documents: update them once the caliber change is saved, from the changing client.
  Hooks.on("updateItem", (item, changes, options, userId) => {
    if ( (userId !== game.user.id) || (foundry.utils.getProperty(changes, "system.rarity") === undefined) ) return;
    const caliber = gadgetCaliber(item, item.system.rarity);
    if ( !caliber ) return;
    const updates = effectUpdates(item, caliber.value);
    if ( updates.length ) item.updateEmbeddedDocuments("ActiveEffect", updates);
  });
}

/**
 * The caliber a gadget is set to and its calibers above the printed one.
 * @param {Item5e} item
 * @param {string} rarity
 * @returns {{ value: number, scaling: number }|null}  Null when the item isn't a gadget or has no caliber.
 */
function gadgetCaliber(item, rarity) {
  const base = Number(item.getFlag(MODULE_ID, "baseCaliber"));
  const value = CALIBER[rarity];
  if ( !base || !value ) return null;
  return { value: Math.max(value, base), scaling: Math.max(0, value - base) };
}

/**
 * Updates for the effects whose change values follow the caliber.
 * @param {Item5e} item
 * @param {number} caliber
 * @returns {object[]}
 */
function effectUpdates(item, caliber) {
  const updates = [];
  for ( const effect of item.effects ) {
    const values = effect.getFlag(MODULE_ID, "caliberValues");
    if ( !Array.isArray(values) || !values.length ) continue;
    const value = String(values[Math.min(caliber, values.length) - 1]);
    const source = effect.toObject();
    const path = source.system?.changes ? "system.changes" : "changes";
    const changes = foundry.utils.getProperty(source, path) ?? [];
    if ( changes.every(c => c.value === value) ) continue;
    updates.push({ _id: effect.id, [path]: changes.map(c => ({ ...c, value })) });
  }
  return updates;
}
