# Espionage 5e

Modern espionage rules for the [dnd5e](https://github.com/foundryvtt/dnd5e) system on Foundry VTT, built on the 2014 rules. The module reconfigures dnd5e. It adds no new sheets: characters, rolls, advancement and the rest of dnd5e work as usual.

**Mechanics only.** The module ships rules configuration and a small compendium of base tools. It contains no classes, gadgets, NPCs or setting material.

## What it changes

| Area | Change |
|---|---|
| Rules version | Switches the world to dnd5e **Legacy (2014)** rules on first load (setting, on by default). |
| Skills | 16 skills. Removes Arcana, Animal Handling, History, Investigation, Nature, Performance and Religion. Adds Espionage, Infotech, Mechanics and Tactics (Int) and Infiltration (Wis). |
| Hacking | Replaces spellcasting. Programs are spell items: caliber 1–5 is the spell level, caliber 0 is a hacking action, program types replace schools. Executable slots follow the hacker table, are occupied while a program runs, and free up on a short rest (setting). |
| Weapons | Categories: simple melee, traditional melee, simple ranged, military ranged, heavy, explosives (plus a grenades proficiency). New properties: Armor Piercing, Anti-Air, Blast, Burst Fire, Full Auto, Garrote, Guided, Mounted, Spread, Taser, Thrown (Explosive), Suppressed. |
| Armor | Light, medium, heavy and shields, with no fantasy base armors. |
| Tools | Climbing, disguise, electrician's, first aid, fingerprint, forensic, forgery, gun cleaning, hacking, mechanic's, surgeon's and thieves' tools. |
| Vehicles | Eight proficiency categories as tools: motorbikes, cars, heavy goods vehicles, tanks, helicopters, planes, ships, unmanned. |
| Damage | Adds Coding (software and operating systems only) and Radiation. Lightning becomes Electrical and poison becomes Toxic. Removes necrotic, psychic, radiant and thunder. |
| Currency | US dollars. The internal key stays `gp`, which dnd5e requires. |
| Languages | Real-world languages and sign languages. |
| Item rarity | Shown as caliber 1–5: common is caliber 1, legendary is caliber 5. |
| Ranged critical hits | Two character flags under Special Traits, settable by Active Effects: `flags.dnd5e.rangedCriticalThreshold` (crit range for ranged weapon attacks, thrown included) and `flags.dnd5e.rangedCriticalDamageDice` (extra weapon dice on a ranged critical; a number or a roll-data formula such as `@scale.sharpshooter.headshot`). dnd5e's own flags don't split melee from ranged. |
| Mission rest | A **Mission Rest** button next to Short/Long Rest (character, NPC and group sheets; the group button requests it from every member) and a **Per Mission** recovery period for item uses. It recovers everything a long rest does, plus all hit dice, all actor resources and per-mission uses. |
| Hacking Attack die | Character flag `flags.dnd5e.hackingAttackDice` (number of d6, set by Active Effects with Upgrade): the hacking Attack action rolls that many d6 instead of 1d4. Applies to attack activities on hacking-action programs, including copies already on sheets. |
| Save advantage vs. threats | Character flags `flags.dnd5e.saveAdvantagePoisoned`, `saveAdvantageToxins` and `saveAdvantageFrightened`: a saving throw rolled from an activity's chat card gets advantage when that activity applies the poisoned / frightened condition, deals toxic damage, or comes from a poison or toxin (also matched from the item's name and description, since stat blocks often impose conditions only in text). dnd5e's advantage rules can't tell what a save is against. |
| Zero-day | Character flag `flags.dnd5e.hackingZeroDay`: damage rolled by the actor's programs carries a `zeroDay` property, and coding damage with it is doubled against actors flagged `flags.espionage-5e.operatingSystem` (as a vulnerability; no effect if already vulnerable). Works in the damage tray preview and application. |
| Mission restock | Items flagged `flags.espionage-5e.missionRestock` (a number) have their quantity restored to it by the Mission Rest — e.g. the 3 clips issued with class weapons. |
| Situational defenses | Character flags: `flags.dnd5e.rangedAttackACBonus` (AC bonus against ranged weapon attacks, applied to the AC stored on the attack card), `criticalImmunity` (critical hits against you are rolled as normal hits when every target has it), `stealthAdvantageStill` (Stealth advantage in combat while the token hasn't moved this turn, from Foundry's token movement history). |
| Gadget calibers | A gadget flagged `flags.espionage-5e.baseCaliber` scales when its Caliber (item rarity) is raised above the printed one: dnd5e's item scaling is set to the calibers above (scaled damage dice; `@scaling.increase` in DCs, areas, durations and uses), and effects flagged `caliberValues` get the value for the new caliber. |
| Heat-seeking missiles | Character flag `flags.dnd5e.heatSeeking` (set while the Heat-Seeking Missile gadget is equipped): ranged attacks with missile/rocket launchers against targets that are all Large or bigger open with advantage (switch to Normal when the target has no heat source). |
| Firewalls | Firewall programs (school `fwl`) carry their trigger data in `flags.espionage-5e.firewall` (`triggers`, `save`, `check`, `damage`, `afterSave`, `note`, `saveDC`/`ac` per caliber). When a hacking program is used with device tokens targeted, the GM gets a whispered card listing each running (prepared) firewall it triggers, with save/check request links at the firewall's caliber (its spell level). A firewall dropped onto a device actor (`flags.espionage-5e.deviceCaliber`) runs at the device's caliber, and the device's free executable slots track its running programs. |
| Connection range | Token statuses for devices: Wired Connection, Online, No Wireless. Using a hacking program with a device targeted is cancelled when the device can't be reached (not wired or online, and more than 20 feet away or without wireless). Devices reached wirelessly are remembered on the hacker, and a move that takes them out of 20 feet whispers that the connection is lost. |
| Terminal export | Device actors get an **Export to Terminal** header control (GM). Pick a journal: each text page becomes a file of the [Immersive Terminal for RPGs](https://github.com/flippelt/Immersive-Terminal-for-RPGs), and checked pages are locked behind the device: its caliber and Bypass DC (`flags.espionage-5e.bypassDC` per caliber on the device and its running firewalls, plus `bypassBonus`), the running firewall that reacts to the Bypass action (`save` + `saveDC`; a running `afterSave` firewall makes a failed save trace the hacker), and a login password when a `login` firewall runs. Copy a link that opens the terminal (setting: Terminal URL) or download the JSON for the scenario forge. |
| NPC difficulty | The challenge rating is shown as **Difficulty** (comparable to an agent's level) and grants XP from the Experience Points by Difficulty Rating table (difficulty 1 = 50 XP … 30 = 38,750 XP) instead of 5e's CR values. |

## Install

Manifest URL:

```
https://github.com/flippelt/espionage-5e/releases/download/latest/module.json
```

Requires Foundry VTT v14 and dnd5e 6.1 or later.

## Development

```sh
npm ci --ignore-scripts
npm run build      # validate YAML sources → compile packs → dist/espionage-5e.zip
```

Compendium sources are YAML under `src/packs/<pack>/`, kept flat because `compilePack` does not recurse into subfolders. Compiled packs are build output and are not committed.

## License

Game mechanics are Open Game Content under the [OGL 1.0a](LICENSE); see the designation at the top of that file. Code is also available under the [MIT License](LICENSE-CODE).
