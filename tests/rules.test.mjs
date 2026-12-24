import { test } from "node:test";
import assert from "node:assert/strict";
import { rinse, sortMenus, autorecMatch, activitiesOf, isUsable, ownSetting, animationStatus, itemsToSetUp, isAAWindow,
  panelLeft }
  from "../scripts/rules.mjs";

const act = (name = "", flags) => ({ name, ...(flags ? { flags: { autoanimations: flags } } : {}) });
const item = (name, type, { activities = [act()], flags, sort = 0, level } = {}) => ({
  name, type, sort, ...(flags ? { flags: { autoanimations: flags } } : {}),
  system: { activities: new Map(activities.map((a, i) => [`a${i}`, a])), ...(level !== undefined ? { level } : {}) }
});

const menus = sortMenus({
  melee: [{ label: "Sword" }, { label: "Greatsword" }, { label: "Dagger", advanced: { excludedTerms: ["Bite"] } }],
  range: [{ label: "Bow" }],
  ontoken: [{ label: "Cure Wounds", advanced: { exactMatch: true } }],
  templatefx: [], aura: [], preset: [],
  aefx: [{ label: "Bless" }]
});

test("rinses names like AA", () => {
  assert.equal(rinse(" Great  Sword "), "greatsword");
  assert.equal(rinse(undefined), "");
});

test("matches autorec like AA", () => {
  assert.equal(autorecMatch(menus, "Longsword +1")?.label, "Sword");
  assert.equal(autorecMatch(menus, "Greatsword")?.label, "Greatsword", "longest label first");
  assert.equal(autorecMatch(menus, "Shortbow")?.label, "Bow");
  assert.equal(autorecMatch(menus, "Cure Wounds")?.label, "Cure Wounds");
  assert.equal(autorecMatch(menus, "Mass Cure Wounds"), null, "exact match only");
  assert.equal(autorecMatch(menus, "Dagger Bite"), null, "excluded term");
  assert.equal(autorecMatch(menus, "Bless"), null, "active-effect menu not used for items");
  assert.equal(autorecMatch(menus, "Fireball"), null);
  assert.equal(autorecMatch(null, "Sword"), null);
});

test("reads activities and usability", () => {
  assert.equal(activitiesOf(item("A", "weapon", { activities: [act(), act()] })).length, 2);
  assert.equal(activitiesOf({ system: { activities: { x: act() } } }).length, 1);
  assert.equal(isUsable({ name: "Loot", type: "loot", system: {} }), false);
  assert.equal(isUsable(item("Gem", "loot", { activities: [] })), false);
  assert.equal(isUsable(item("Sword", "weapon")), true);
});

test("reads AA's own flags", () => {
  assert.equal(ownSetting({}), null);
  assert.equal(ownSetting({ flags: { autoanimations: { isEnabled: true, isCustomized: false } } }), null);
  assert.equal(ownSetting({ flags: { autoanimations: { isEnabled: true, isCustomized: true } } }), "custom");
  assert.equal(ownSetting({ flags: { autoanimations: { isEnabled: false, isCustomized: true } } }), "off");
  assert.equal(ownSetting({ flags: { autoanimations: { killAnim: true } } }), "off");
});

test("ignores own flags older than AA reads (AA 8 drops them instead of converting them)", () => {
  const minVersion = 5;
  const flags = f => ({ flags: { autoanimations: f } });
  assert.equal(ownSetting(flags({ isEnabled: true, isCustomized: true, version: 4 }), { minVersion }), null);
  assert.equal(ownSetting(flags({ killAnim: true }), { minVersion }), null, "no version at all");
  assert.equal(ownSetting(flags({ isEnabled: true, isCustomized: true, version: 5 }), { minVersion }), "custom");
  assert.equal(ownSetting(flags({ isEnabled: false, version: "5" }), { minVersion }), "off");
  assert.equal(ownSetting(flags({ isEnabled: true, isCustomized: true, version: 4 })), "custom", "AA 6 converts them");

  const old = item("Fireball", "spell", { flags: { isEnabled: true, isCustomized: true, version: 4 } });
  const oldActivity = item("Ice Knife", "spell", { activities: [act("", { isCustomized: true, version: 4 })] });
  assert.deepEqual(animationStatus(old, { menus, minVersion }), { status: "none" });
  assert.deepEqual(itemsToSetUp([old, oldActivity], { menus, minVersion }).map(i => i.name), ["Fireball", "Ice Knife"]);
  assert.deepEqual(itemsToSetUp([old, oldActivity], { menus }), []);
});

test("recognises AA's item window", () => {
  assert.equal(isAAWindow("AA-item-settings"), true, "AA 6: one fixed id");
  assert.equal(isAAWindow("AA-item-settings-Actor-abc-Item-def"), true, "AA 8: one per item");
  assert.equal(isAAWindow("AA-autorec-settings"), false);
  assert.equal(isAAWindow(undefined), false);
  assert.equal(isAAWindow("AA-item-settings-Item-a", "AA-item-settings-Item-a"), true);
  assert.equal(isAAWindow("AA-item-settings-Item-b", "AA-item-settings-Item-a"), false, "another item's window");
});

test("puts the panel beside AA's window", () => {
  const panel = { left: 120, width: 300 };
  assert.equal(panelLeft(panel, { left: 530, width: 860 }), 120, "wide screen: already beside it");
  assert.equal(panelLeft(panel, { left: 370, width: 860 }), 60, "1600 px: moves left");
  assert.equal(panelLeft(panel, { left: 210, width: 860 }), 10, "small screen: as far as it goes");
  assert.equal(panelLeft({ left: 900, width: 300 }, { left: 20, width: 860 }), 900, "to the right of it");
  assert.equal(panelLeft(panel, undefined), 120);
  assert.equal(panelLeft(panel, { left: null, width: 860 }), 120, "window not placed yet");
});

test("works out an item's animation status", () => {
  assert.deepEqual(animationStatus(item("Fireball", "spell"), { menus }), { status: "none" });
  assert.deepEqual(animationStatus(item("Fireball", "spell", { flags: { isEnabled: true, isCustomized: true } }),
    { menus }), { status: "custom" });
  assert.deepEqual(animationStatus(item("Fireball", "spell", { activities: [act("", { isEnabled: false })] }),
    { menus }), { status: "off" });
  assert.deepEqual(animationStatus(item("Fireball", "spell", { activities: [act(), act("Cast", { isCustomized: true })] }),
    { menus }), { status: "custom" }, "any configured activity counts");
  assert.deepEqual(animationStatus(item("Longsword", "weapon"), { menus }), { status: "autorec", match: "Sword" });
  assert.deepEqual(animationStatus(item("Javelin", "weapon", { activities: [act("Throw with bow")] }), { menus }),
    { status: "autorec", match: "Bow" }, "activity names count");
  assert.deepEqual(animationStatus(item("Longsword", "weapon"), { menus: null }), { status: "none" },
    "autorec switched off");
});

test("lists the items to set up, in sheet order", () => {
  const items = [
    item("Bag", "loot", { activities: [] }),
    item("Second Wind", "feat"),
    item("Fireball", "spell", { level: 3 }),
    item("Fire Bolt", "spell", { level: 0 }),
    item("Longsword", "weapon"),
    item("Warhammer", "weapon", { flags: { isCustomized: true } }),
    item("Club", "weapon"),
    item("Potion", "consumable")
  ];
  assert.deepEqual(itemsToSetUp(items, { menus }).map(i => i.name),
    ["Club", "Fire Bolt", "Fireball", "Second Wind", "Potion"]);
  assert.deepEqual(itemsToSetUp(items, { menus, includeAutorec: true }).map(i => i.name),
    ["Club", "Longsword", "Fire Bolt", "Fireball", "Second Wind", "Potion"]);
  assert.deepEqual(itemsToSetUp([], { menus }), []);
});
