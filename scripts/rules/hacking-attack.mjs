/**
 * Hacking Attack damage die.
 *
 * The hacking Attack action deals 1d4 coding damage, and some features make it stronger (e.g. 1d6, then 2d6). dnd5e has
 * no way for an Active Effect to change another item's damage, so this adds a character flag and swaps the die when
 * the Attack action's damage is rolled:
 *
 * - `flags.dnd5e.hackingAttackDice` (number): number of d6 that replace the hacking Attack action's base die.
 *   Set it with the `upgrade` change mode, so the best feature wins when several apply.
 *
 * The hacking Attack action is recognized as an attack activity on a hacking-action program (spell school `hka`,
 * caliber 0), so copies already on actor sheets work without being re-imported.
 */

export function configureHackingAttack() {
  CONFIG.DND5E.characterFlags.hackingAttackDice = {
    name: "ESPIONAGE5E.Flags.HackingAttackDice",
    hint: "ESPIONAGE5E.Flags.HackingAttackDiceHint",
    section: "DND5E.Feats",
    type: Number,
    placeholder: 0
  };

  // The damage dialog rebuilds roll configs in place without regenerating their parts, so replacing the base part
  // here survives a critical toggle or a damage type change in the dialog.
  Hooks.on("dnd5e.preRollDamageV2", config => {
    const activity = config.subject;
    const item = activity?.item;
    if ( (activity?.type !== "attack") || (item?.type !== "spell") || (item.system.school !== "hka") ) return;
    const dice = Math.floor(Number(activity.actor?.getFlag("dnd5e", "hackingAttackDice")));
    if ( !(dice > 0) ) return;
    const roll = config.rolls?.find(r => r.base) ?? config.rolls?.[0];
    if ( !roll?.parts?.length || !/^\d*d\d+$/i.test(roll.parts[0]) ) return;
    roll.parts[0] = `${dice}d6`;
  });
}
