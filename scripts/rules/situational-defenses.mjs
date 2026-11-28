/**
 * Situational bonuses that depend on the attack or on what the character did this turn — things dnd5e's own rules
 * can't test. Each is a character flag (Special Traits, settable by Active Effects):
 *
 * - `flags.dnd5e.rangedAttackACBonus` (number): bonus to AC against ranged weapon attacks (e.g. a shield that diverts
 *   bullets). Added to the target's AC stored on the attack card, which decides hit or miss. Ranged weapon attacks
 *   include NPC firearms (which dnd5e models as natural weapons) and thrown weapons.
 * - `flags.dnd5e.criticalImmunity` (boolean): a critical hit against the character becomes a normal hit — its damage
 *   is rolled without critical dice when every targeted token has the flag.
 * - `flags.dnd5e.stealthAdvantageStill` (boolean): advantage on Dexterity (Stealth) checks in combat while the token
 *   hasn't moved this turn (Foundry clears token movement history at the start of each turn).
 */

const RANGED = "rwak";

export function configureSituationalDefenses() {
  const flags = CONFIG.DND5E.characterFlags;
  flags.rangedAttackACBonus = {
    name: "ESPIONAGE5E.Flags.RangedAttackACBonus",
    hint: "ESPIONAGE5E.Flags.RangedAttackACBonusHint",
    section: "DND5E.Feats",
    type: Number,
    placeholder: 0
  };
  flags.criticalImmunity = {
    name: "ESPIONAGE5E.Flags.CriticalImmunity",
    hint: "ESPIONAGE5E.Flags.CriticalImmunityHint",
    section: "DND5E.Feats",
    type: Boolean
  };
  flags.stealthAdvantageStill = {
    name: "ESPIONAGE5E.Flags.StealthAdvantageStill",
    hint: "ESPIONAGE5E.Flags.StealthAdvantageStillHint",
    section: "DND5E.Feats",
    type: Boolean
  };

  // AC against ranged weapon attacks: adjust the AC dnd5e captured for each target on the attack card.
  Hooks.on("dnd5e.preRollAttackV2", (config, dialog, message) => {
    const activity = config.subject;
    if ( activity?.getActionType?.(config.attackMode) !== RANGED ) return;
    const targets = message?.data?.system?.targets ?? [];
    let changed = false;
    for ( const target of targets ) {
      if ( target.ac === null ) continue;
      const actor = fromUuidSync(target.actor, { strict: false });
      const bonus = Math.floor(Number(actor?.getFlag("dnd5e", "rangedAttackACBonus")));
      if ( !bonus ) continue;
      target.ac += bonus;
      changed = true;
    }
    if ( changed && (targets.length === 1) && (config.target !== undefined) ) config.target = targets[0].ac;
  });

  // Critical immunity: roll the damage of a critical hit as a normal hit when every target has the flag.
  Hooks.on("dnd5e.preRollDamageV2", config => {
    if ( !config.isCritical ) return;
    const targets = Array.from(game.user.targets ?? []).map(t => t.actor).filter(a => a);
    if ( !targets.length || !targets.every(a => a.getFlag("dnd5e", "criticalImmunity")) ) return;
    config.isCritical = false;
    for ( const roll of config.rolls ?? [] ) {
      roll.options ??= {};
      roll.options.isCritical = false;
    }
  });

  // Stealth while standing still: in combat, with no movement recorded for the token this turn.
  Hooks.on("dnd5e.preRollSkillV2", config => {
    if ( config.skill !== "ste" ) return;
    const actor = config.subject;
    if ( !actor?.getFlag("dnd5e", "stealthAdvantageStill") ) return;
    const token = actor.isToken ? actor.token : actor.getActiveTokens(false, true)[0];
    const combatant = token?.combatant;
    if ( !combatant?.combat?.started ) return;
    if ( (token.movementHistory?.length ?? 0) === 0 ) config.advantage = true;
  });
}
