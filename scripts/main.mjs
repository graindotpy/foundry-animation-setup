import { MODULE_ID, AA_ID, AA8_FLAG_VERSION, AUTOREC_MENUS, sortMenus, animationStatus, itemsToSetUp, isAAWindow,
  panelLeft }
  from "./rules.mjs";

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

/** AA 8's own function for opening an item's window; AA 6 has none. AA 8 also has a Save button in that window. */
function aaOpenMenu() {
  const open = globalThis.AutomatedAnimations?.openAnimationMenu;
  return (typeof open === "function") ? open : null;
}

/** The oldest item flags the installed AA still reads. */
const minFlagVersion = () => aaOpenMenu() ? AA8_FLAG_VERSION : 0;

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
  return itemsToSetUp(actor.items.contents, { menus: autorecMenus(), includeAutorec, minVersion: minFlagVersion() });
}

/* -------------------------------------------- */
/*  Opening AA's window                         */
/* -------------------------------------------- */

/**
 * AA's open item window, or undefined. Looks in Foundry's lists of open applications before the page, because
 * Foundry v14 can move a window out into a browser window of its own, where it is still open but no longer in this page.
 * @param {string|null} [id]  Only the window with this id; any AA item window when left out.
 * @returns {{close: Function}|undefined}
 */
function aaWindow(id = null) {
  const apps = [...(foundry.applications.instances?.values() ?? []), ...Object.values(ui.windows ?? {})];
  const app = apps.find(a => isAAWindow(a.id, id));
  if ( app ) return app;
  const element = [...document.querySelectorAll("[id^=AA-item-settings]")].find(e => isAAWindow(e.id, id));
  return element && {
    close: async () => element.querySelector(".header-button.close, [data-action=close]")?.click()
  };
}

/**
 * Open Automated Animations' animation window for an item. AA 8 has a function for this. AA 6 has none, so take the
 * "Automated Animations" control it adds to the item sheet's header and run it, without rendering the sheet.
 * @returns {Promise<{id: string|null}|null>}  The window's id where AA gives it, or null if there was no way to open it.
 */
async function openAAWindow(item) {
  const openMenu = aaOpenMenu();
  if ( openMenu ) {
    const app = await openMenu(item);
    return { id: app?.id ?? null };
  }
  const sheet = item.sheet;
  let controls = [];
  try {
    if ( typeof sheet?._headerControlButtons === "function" ) controls = [...sheet._headerControlButtons()];
  } catch (err) { console.warn(`${MODULE_ID} | could not read the item sheet's header controls`, err); }
  const control = controls.find(c => (c.class === "aaItemSettings") || /fa-biohazard/.test(c.icon ?? ""));
  if ( typeof control?.onClick !== "function" ) return null;
  await control.onClick.call(sheet, new PointerEvent("click"));
  return { id: null };
}

/**
 * Open Automated Animations' animation window for an item.
 * @returns {Promise<boolean>} Whether there was a way to open it.
 */
export async function openAnimationWindow(item) {
  return !!await openAAWindow(item);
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
  if ( aaWindow() ) return ui.notifications.warn(L("Warn.WindowOpen"));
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
  if ( aaWindow() ) return ui.notifications.warn(L("Warn.WindowOpen"));
  try {
    return await runWalkthrough(actor, items);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(L("Warn.Failed", { error: err.message }));
  }
}

async function runWalkthrough(actor, items) {
  const state = running = { stopped: false, index: 0, items, actor, panel: null, windowId: null, placed: false };
  state.panel = new WalkthroughPanel(state);
  let skipped = 0;
  try {
    for ( ; state.index < items.length; state.index++ ) {
      if ( state.stopped ) break;
      const item = items[state.index];
      if ( !actor.items.has(item.id) ) { skipped++; continue; }
      await state.panel.render({ force: true });
      const opened = await openAAWindow(item);
      if ( !opened ) {
        ui.notifications.error(L("Warn.NoControl"));
        state.stopped = true;
        break;
      }
      state.windowId = opened.id;
      // Wait for AA's window to appear, then for the GM to close it.
      const shown = await waitFor(() => aaWindow(opened.id), { timeout: 10000, stop: () => state.stopped });
      if ( !shown ) {
        if ( !state.stopped ) ui.notifications.error(L("Warn.NoWindow", { name: item.name }));
        state.stopped = true;
        break;
      }
      if ( !state.placed ) {
        // Only for the first window, so the panel stays where the GM drags it.
        state.placed = true;
        const { left } = state.panel.position;
        const beside = panelLeft(state.panel.position, aaWindow(opened.id)?.position);
        if ( beside !== left ) state.panel.setPosition({ left: beside });
      }
      await waitFor(() => !aaWindow(opened.id), { stop: () => state.stopped });
      // Give AA's last update a moment to land.
      await sleep(300);
    }
  } finally {
    running = null;
    await state.panel.close({ animate: false }).catch(() => {});
  }
  const visited = items.slice(0, state.index).filter(i => actor.items.has(i.id));
  const done = visited.filter(i => animationStatus(actor.items.get(i.id), { minVersion: minFlagVersion() }).status !== "none").length;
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
      <p class="hint">${L(aaOpenMenu() ? "Panel.HintSave" : "Panel.Hint")}</p>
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
    // AA 8 asks before it drops unsaved changes; don't ask twice while that question is open.
    if ( this.closingAA ) return;
    this.closingAA = true;
    try { await aaWindow(this.walk.windowId)?.close(); }
    finally { this.closingAA = false; }
  }

  /** Stop after this item: AA's window stays open so you can finish it. */
  static async #onStop() {
    this.walk.stopped = true;
    await this.close();
  }
}
