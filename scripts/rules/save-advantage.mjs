/**
 * Saving throw advantage against specific threats.
 *
 * Several features give advantage on saving throws "against being poisoned", "against poison and toxins" or "against
 * being frightened". dnd5e's advantage rules can't express that (a saving throw doesn't know what it's against), so
 * these character flags are read when a save is rolled from an activity's chat card, and the activity that asked for
 * the save decides whether they apply:
 *
 * - `flags.dnd5e.saveAdvantagePoisoned`: the activity applies the poisoned condition.
 * - `flags.dnd5e.saveAdvantageToxins`: the activity applies the poisoned condition, deals poison (toxic) damage, or
 *   belongs to a poison consumable or an item named or described as a poison, toxin, venom or nerve agent.
 * - `flags.dnd5e.saveAdvantageFrightened`: the activity applies the frightened condition.
 *
 * Many stat blocks impose conditions only in their text ("…or be frightened"), so a condition named in the item's
 * description counts as applied too.
 *
 * Saves rolled straight from the sheet don't come from an activity: use the roll dialog's Advantage button there.
 */

const TOXIN_WORDS = /\b(poison(ed|ous)?|toxins?|toxic|venom(ous)?|neurotoxins?|nerve agents?)\b/i;

const FLAGS = {
  saveAdvantagePoisoned: threat => threat.statuses.has("poisoned"),
  saveAdvantageToxins: threat => threat.statuses.has("poisoned") || threat.damage.has("poison") || threat.toxin,
  saveAdvantageFrightened: threat => threat.statuses.has("frightened")
};

export function configureSaveAdvantage() {
  for ( const key of Object.keys(FLAGS) ) {
    const name = key.slice(0, 1).toUpperCase() + key.slice(1);
    CONFIG.DND5E.characterFlags[key] = {
      name: `ESPIONAGE5E.Flags.${name}`,
      hint: `ESPIONAGE5E.Flags.${name}Hint`,
      section: "DND5E.Feats",
      type: Boolean
    };
  }

  Hooks.on("dnd5e.preRollSavingThrowV2", (config, dialog, message) => {
    const actor = config.subject;
    const flags = Object.keys(FLAGS).filter(k => actor?.getFlag("dnd5e", k));
    if ( !flags.length ) return;
    const threat = describeThreat(message?.data?.system?.origin);
    if ( !threat ) return;
    if ( flags.some(k => FLAGS[k](threat)) ) config.advantage = true;
  });
}

/**
 * What the activity behind a save card does: the statuses its effects apply (or its item's description names), its
 * damage types, and whether its item is a poison or toxin.
 * @param {string|ChatMessage} origin  The chat message (or its id) whose save button was used.
 * @returns {{ statuses: Set<string>, damage: Set<string>, toxin: boolean }|null}
 */
function describeThreat(origin) {
  const msg = typeof origin === "string" ? game.messages.get(origin) : origin;
  const activity = msg?.getAssociatedActivity?.();
  if ( !activity ) return null;
  const item = activity.item;
  const statuses = new Set();
  // Pre-roll hooks are synchronous, so read the effect without dnd5e's (possibly async) `getEffect()`.
  for ( const entry of activity.applicableEffects ?? [] ) {
    const effect = entry.uuid ? fromUuidSync(entry.uuid, { strict: false }) : item?.effects.get(entry._id);
    for ( const s of effect?.statuses ?? [] ) statuses.add(s);
  }
  const damage = new Set();
  for ( const part of activity.damage?.parts ?? [] ) for ( const t of part.types ?? [] ) damage.add(t);
  const description = (item?.system.description?.value ?? "").replace(/<[^>]+>/g, " ").toLowerCase();
  for ( const s of ["poisoned", "frightened"] ) if ( new RegExp(`\\b${s}\\b`).test(description) ) statuses.add(s);
  const toxin = ((item?.type === "consumable") && (item.system.type?.value === "poison"))
    || TOXIN_WORDS.test(`${item?.name ?? ""} ${description}`);
  return { statuses, damage, toxin };
}
