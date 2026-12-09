import { MODULE_ID, AA_ID, AUTOREC_MENUS, sortMenus, animationStatus, itemsToSetUp } from "./rules.mjs";

/** The id of Automated Animations' item animation window (one at a time). */
const AA_WINDOW_ID = "AA-item-settings";
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const L = (key, data) => data ? game.i18n.format(`GSAS.${key}`, data) : game.i18n.localize(`GSAS.${key}`);

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "includeAutorec", {
    name: "GSAS.Settings.includeAutorec.Name", hint: "GSAS.Settings.includeAutorec.Hint",
    scope: "world", config: true, type: Boolean, default: false
  });
});

Hooks.once("ready", () => {
  game.modules.get(MODULE_ID).api = { start: startWalkthrough, findItems, openAnimationWindow };
});

/* -------------------------------------------- */
/*  Actor sheet "..." menu                      */
/* -------------------------------------------- */

Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  const actor = app.document;
  if ( !(actor instanceof Actor) || (app.document.documentName !== "Actor") ) return;
  if ( controls.some(c => c.action === "grainserverAnimationSetup") ) return;
  controls.push({
    action: "grainserverAnimationSetup",
    icon: "fa-solid fa-wand-magic-sparkles",
    label: "GSAS.Menu",
    visible: () => canUse(actor),
    onClick: () => startWalkthrough(actor)
  });
});

function aaActive() {
  return !!game.modules.get(AA_ID)?.active;
}

function aaSetting(key, fallback) {
  try { return game.settings.get(AA_ID, key); } catch { return fallback; }
}

function canUse(actor) {
  if ( !aaActive() || !actor?.isOwner ) return false;
  return game.user.isGM || !aaSetting("hideFromPlayers", false);
}

/* -------------------------------------------- */
/*  Finding items                               */
/* -------------------------------------------- */

/** AA's global Automatic Recognition menus, or null when autorec is switched off. */
function autorecMenus() {
  if ( aaSetting("disableAutoRec", false) ) return null;
  const lists = {};
  for ( const k of AUTOREC_MENUS ) lists[k] = aaSetting(`aaAutorec-${k}`, []);
  return sortMenus(lists);
}

/** The actor's usable items that AA would not animate. */
export function findItems(actor, { includeAutorec } = {}) {
  includeAutorec ??= game.settings.get(MODULE_ID, "includeAutorec");
  return itemsToSetUp(actor.items.contents, { menus: autorecMenus(), includeAutorec });
}

/* -------------------------------------------- */
/*  Opening AA's window                         */
/* -------------------------------------------- */

const aaWindowElement = () => document.getElementById(AA_WINDOW_ID);
const aaWindowApp = () => Object.values(ui.windows).find(w => w.id === AA_WINDOW_ID)
  ?? foundry.applications.instances?.get?.(AA_WINDOW_ID);

/**
 * Open Automated Animations' animation window for an item. AA has no public API for this, so take the
 * "Automated Animations" control AA adds to the item sheet's header and run it, without rendering the sheet.
 * @returns {Promise<boolean>} Whether AA's control was found.
 */
export async function openAnimationWindow(item) {
  const sheet = item.sheet;
  let controls = [];
  try {
    if ( typeof sheet?._headerControlButtons === "function" ) controls = [...sheet._headerControlButtons()];
  } catch (err) { console.warn(`${MODULE_ID} | could not read the item sheet's header controls`, err); }
  const control = controls.find(c => (c.class === "aaItemSettings") || /fa-biohazard/.test(c.icon ?? ""));
  if ( typeof control?.onClick !== "function" ) return false;
  await control.onClick.call(sheet, new PointerEvent("click"));
  return true;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitFor(test, { timeout = Infinity, interval = 200, stop = () => false } = {}) {
  const end = Date.now() + timeout;
  while ( !test() ) {
    if ( stop() || (Date.now() > end) ) return false;
    await sleep(interval);
  }
  return true;
}

/* -------------------------------------------- */
/*  The walkthrough                             */
/* -------------------------------------------- */

let running = null;

export async function startWalkthrough(actor) {
  if ( !aaActive() ) return ui.notifications.warn(L("Warn.NoAA"));
  if ( running ) {
    running.panel?.bringToFront?.();
    return ui.notifications.warn(L("Warn.Running"));
  }
  if ( aaWindowElement() ) return ui.notifications.warn(L("Warn.WindowOpen"));
  const items = findItems(actor);
  if ( !items.length ) return ui.notifications.info(L("Done.Nothing", { name: actor.name }));

  const list = items.map(i => `<li><img src="${esc(i.img)}" alt=""> ${esc(i.name)}</li>`)
    .join("");
  const go = await foundry.applications.api.DialogV2.confirm({
    window: { title: L("Title"), icon: "fa-solid fa-wand-magic-sparkles" },
    classes: ["gsas-dialog"],
    content: `<p>${L("Confirm.Intro", { count: items.length, name: actor.name })}</p><ul class="gsas-list">${list}</ul>`
      + `<p class="hint">${L("Confirm.Hint")}</p>`,
    yes: { label: L("Confirm.Start"), icon: "fa-solid fa-play" },
    no: { label: L("Confirm.Cancel") },
    rejectClose: false
  });
  if ( !go ) return;
  // Another walkthrough may have started while this confirmation was open.
  if ( running ) return ui.notifications.warn(L("Warn.Running"));
  if ( aaWindowElement() ) return ui.notifications.warn(L("Warn.WindowOpen"));
  try {
    return await runWalkthrough(actor, items);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(L("Warn.Failed", { error: err.message }));
  }
}

async function runWalkthrough(actor, items) {
  const state = running = { stopped: false, index: 0, items, actor, panel: null };
  state.panel = new WalkthroughPanel(state);
  let skipped = 0;
  try {
    for ( ; state.index < items.length; state.index++ ) {
      if ( state.stopped ) break;
      const item = items[state.index];
      if ( !actor.items.has(item.id) ) { skipped++; continue; }
      await state.panel.render({ force: true });
      const opened = await openAnimationWindow(item);
      if ( !opened ) {
        ui.notifications.error(L("Warn.NoControl"));
        state.stopped = true;
        break;
      }
      // Wait for AA's window to appear, then for the GM to close it.
      const shown = await waitFor(() => aaWindowElement(), { timeout: 10000, stop: () => state.stopped });
      if ( !shown ) {
        if ( !state.stopped ) ui.notifications.error(L("Warn.NoWindow", { name: item.name }));
        state.stopped = true;
        break;
      }
      await waitFor(() => !aaWindowElement(), { stop: () => state.stopped });
      // AA saves as you go; give the last update a moment to land.
      await sleep(300);
    }
  } finally {
    running = null;
    await state.panel.close({ animate: false }).catch(() => {});
  }
  const visited = items.slice(0, state.index).filter(i => actor.items.has(i.id));
  const done = visited.filter(i => animationStatus(actor.items.get(i.id), { menus: null }).status !== "none").length;
  const left = findItems(actor).length;
  ui.notifications.info(L(state.stopped ? "Done.Stopped" : "Done.Finished",
    { done, visited: visited.length, left, name: actor.name }));
  return { visited: visited.length, done, left, skipped, stopped: state.stopped };
}

/** A small window beside AA's that says where you are, with Next and Stop. */
class WalkthroughPanel extends foundry.applications.api.ApplicationV2 {
  constructor(state) {
    super({});
    this.walk = state;
  }

  static DEFAULT_OPTIONS = {
    id: "grainserver-animation-setup-panel",
    classes: ["gsas-panel"],
    window: { title: "GSAS.Title", icon: "fa-solid fa-wand-magic-sparkles", minimizable: false },
    position: { width: 300, height: "auto", top: 80, left: 120 },
    actions: {
      next: WalkthroughPanel.#onNext,
      stop: WalkthroughPanel.#onStop
    }
  };

  async _renderHTML() {
    const { items, index, actor } = this.walk;
    const item = items[index];
    const upNext = items.slice(index + 1, index + 4).map(i => `<li>${esc(i.name)}</li>`)
      .join("");
    const div = document.createElement("div");
    div.innerHTML = `
      <p class="gsas-actor">${esc(actor.name)}</p>
      <p class="gsas-progress">${L("Panel.Progress", { n: index + 1, total: items.length })}</p>
      ${item ? `<div class="gsas-current"><img src="${esc(item.img)}" alt=""><strong>${esc(item.name)}</strong></div>` : ""}
      <p class="hint">${L("Panel.Hint")}</p>
      ${upNext ? `<p class="gsas-next-label">${L("Panel.UpNext")}</p><ul class="gsas-next">${upNext}</ul>` : ""}
      <div class="gsas-buttons">
        <button type="button" data-action="next"><i class="fa-solid fa-forward"></i> ${L(index + 1 < items.length ? "Panel.Next" : "Panel.Finish")}</button>
        <button type="button" data-action="stop"><i class="fa-solid fa-stop"></i> ${L("Panel.Stop")}</button>
      </div>`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  /** Closing the panel by hand stops the walkthrough after the current window. */
  _onClose(options) {
    super._onClose?.(options);
    if ( running === this.walk ) this.walk.stopped = true;
  }

  static async #onNext() {
    await closeAAWindow();
  }

  /** Stop after this item: AA's window stays open so you can finish it. */
  static async #onStop() {
    this.walk.stopped = true;
    await this.close();
  }
}

async function closeAAWindow() {
  const app = aaWindowApp();
  if ( app?.close ) await app.close();
  else aaWindowElement()?.querySelector(".header-button.close, [data-action=close]")?.click();
}
