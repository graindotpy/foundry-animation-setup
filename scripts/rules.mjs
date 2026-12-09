/**
 * Pure logic (no Foundry globals), so it can be tested in Node.
 *
 * Mirrors how Automated Animations (autoanimations 6.x, Foundry v13) picks an animation for a dnd5e item:
 * activity flags win over item flags, which win over the global Automatic Recognition ("autorec") menus,
 * matched by activity name first and then item name.
 */

export const MODULE_ID = "grainserver-animation-setup";
export const AA_ID = "autoanimations";
/** The autorec menus AA searches for an item (the active-effect menu is only used for effects). */
export const AUTOREC_MENUS = ["melee", "range", "ontoken", "templatefx", "aura", "preset"];
/** Activity names AA ignores when matching autorec. */
const IGNORED_ACTIVITY_NAMES = ["heal", "summon"];

/** Item types listed first, in this order; everything else follows. */
const TYPE_ORDER = ["weapon", "spell", "feat", "consumable", "equipment", "tool"];

/** Same as AA's rinseName: drop whitespace, lower case. */
export function rinse(name) {
  return String(name ?? "").replace(/\s+/g, "").toLowerCase();
}

/**
 * Combine AA's autorec menus the way AA does: longest label first, split into exact-match and best-match entries.
 * @param {Record<string, object[]>} lists  Menu name -> entries ({label, advanced: {exactMatch, excludedTerms}}).
 */
export function sortMenus(lists = {}) {
  const all = AUTOREC_MENUS.flatMap(k => Array.isArray(lists[k]) ? lists[k] : []);
  all.sort((a, b) => rinse(b?.label).length - rinse(a?.label).length);
  return {
    exact: all.filter(x => x?.advanced?.exactMatch),
    best: all.filter(x => !x?.advanced?.exactMatch)
  };
}

/** AA's allMenuSearch: the autorec entry a name would trigger, or null. */
export function autorecMatch(menus, name) {
  if ( !menus || !name ) return null;
  const rinsed = rinse(name);
  return menus.exact.find(x => x.label && (x.label === name))
    ?? menus.best.find(x => {
      if ( !x.label || !rinsed.includes(rinse(x.label)) ) return false;
      const excluded = x.advanced?.excludedTerms ?? [];
      return !excluded.some(t => t && rinsed.includes(rinse(t)));
    })
    ?? null;
}

/** The item's activities as an array (dnd5e ActivityCollection, a Map, an array or a plain object). */
export function activitiesOf(item) {
  const acts = item?.system?.activities;
  if ( !acts ) return [];
  if ( Array.isArray(acts) ) return acts;
  if ( typeof acts.values === "function" ) return [...acts.values()];
  return Object.values(acts);
}

/** Only items that can be used (have at least one activity) can play an animation. */
export function isUsable(item) {
  return activitiesOf(item).length > 0;
}

/**
 * What the item's or activity's own AA flags say: "custom" (an animation is set), "off" (animation switched off
 * on purpose), or null (nothing set).
 */
export function ownSetting(doc) {
  const flags = doc?.flags?.[AA_ID];
  if ( !flags || (typeof flags !== "object") ) return null;
  if ( flags.killAnim || (flags.isEnabled === false) ) return "off";
  if ( flags.isCustomized ) return "custom";
  return null;
}

/**
 * How AA would animate this item.
 * @param {object} item
 * @param {object} [opts]
 * @param {{exact: object[], best: object[]}|null} [opts.menus]  From sortMenus; null when autorec is off.
 * @returns {{status: "custom"|"off"|"autorec"|"none", match?: string}}
 */
export function animationStatus(item, { menus = null } = {}) {
  const activities = activitiesOf(item);
  const own = ownSetting(item);
  if ( own ) return { status: own };
  for ( const a of activities ) {
    const s = ownSetting(a);
    if ( s ) return { status: s };
  }
  if ( menus ) {
    const names = activities.map(a => a?.name).filter(n => n && !IGNORED_ACTIVITY_NAMES.includes(n.trim()));
    names.push(item?.name);
    for ( const n of names ) {
      const m = autorecMatch(menus, n);
      if ( m ) return { status: "autorec", match: m.label };
    }
  }
  return { status: "none" };
}

/**
 * The actor's items to walk through, in sheet-like order (weapons, spells by level, features, ...).
 * @param {object[]} items
 * @param {object} [opts]
 * @param {object|null} [opts.menus]          See animationStatus.
 * @param {boolean} [opts.includeAutorec]     Also include items only covered by autorec.
 */
export function itemsToSetUp(items, { menus = null, includeAutorec = false } = {}) {
  const wanted = includeAutorec ? ["none", "autorec"] : ["none"];
  const rank = t => { const i = TYPE_ORDER.indexOf(t); return i === -1 ? TYPE_ORDER.length : i; };
  return [...(items ?? [])]
    .filter(i => isUsable(i) && wanted.includes(animationStatus(i, { menus }).status))
    .sort((a, b) => (rank(a.type) - rank(b.type))
      || ((a.type === "spell") ? ((a.system?.level ?? 0) - (b.system?.level ?? 0)) : 0)
      || ((a.sort ?? 0) - (b.sort ?? 0))
      || String(a.name).localeCompare(String(b.name)));
}
