# [Grainserver] Animation Setup

A Foundry VTT module for **dnd5e** that adds **Set up missing animations** to the actor sheet's header (⋮) menu.
It finds the actor's usable items that [Automated Animations](https://foundryvtt.com/packages/autoanimations)
would not animate and opens AA's item animation window for each in turn; closing the window opens the next.

- Foundry VTT v13 with dnd5e 5.x, or v14 with dnd5e 6.x
- Requires Automated Animations (theripper93's version), which needs Sequencer and socketlib: 6.x on Foundry v13, 8.x on v14

## What counts as "no animation"

Mirrors AA's own lookup (`findAnimation.js`): for each item with at least one activity,

1. AA flags on the item or any of its activities (`flags.autoanimations`): `isCustomized` → has an animation;
   `isEnabled: false` or `killAnim` → switched off on purpose. Either way the item is skipped. AA 8 ignores flags older
   than version 5 (AA 6 converted them when the item was used), so with AA 8 those count as nothing set.
2. Otherwise, unless AA's autorec is disabled, the activity names (except "heal"/"summon") and the item name are
   matched against AA's global autorec menus (melee, range, ontoken, templatefx, aura, preset) the same way AA does
   (exact-match entries, then longest label contained in the rinsed name, minus excluded terms). A match → skipped,
   unless the world setting **Include actions Automatic Recognition already animates** is on.

The walkthrough is per item (AA's item-level window), which covers all of the item's activities.

## How it opens AA's window

AA 8 has a public function for its item window, `AutomatedAnimations.openAnimationMenu(item)`; the module calls it and
follows the window it returns. AA 6 has none, so there the module reads the item sheet's header controls
(`sheet._headerControlButtons()`, which runs the `getHeaderControls*` hooks without rendering the sheet), takes
AA's control (class `aaItemSettings`) and calls its `onClick`.

It then waits for that window (`AA-item-settings` in AA 6, `AA-item-settings-<item uuid>` in AA 8) to open and to
close before moving on. It looks in Foundry's list of open applications, not only in the page, because v14 can move a
window into a browser window of its own.

## API

`game.modules.get("grainserver-animation-setup").api`: `start(actor)`, `findItems(actor, {includeAutorec})`,
`openAnimationWindow(item)`.

## Install

Manifest URL: `https://github.com/graindotpy/foundry-animation-setup/releases/latest/download/module.json`.
Every merge to `main` publishes a release.

## Develop

- `npm test` runs the rule tests in Node.
- `node tests/live/run-live.mjs [instance=as1]` runs the live test on a private Foundry instance from
  FoundryKeeper's `fk-live` tool (see that script's header). Run it on both a v13 and a v14 instance. It installs AA, Sequencer, socketlib and a JB2A stand-in into that
  instance only.
