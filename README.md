# [Grainserver] Animation Setup

A Foundry VTT module for **dnd5e** that adds **Set up missing animations** to the actor sheet's header (⋮) menu.
It finds the actor's usable items that [Automated Animations](https://foundryvtt.com/packages/autoanimations)
would not animate and opens AA's item animation window for each in turn; closing the window opens the next.

- Foundry VTT v13, dnd5e 5.x (tested on 13.351 with dnd5e 5.3.3)
- Requires Automated Animations 6.x (theripper93's v13 line; tested with 6.8.7), which needs Sequencer and socketlib.

## What counts as "no animation"

Mirrors AA's own lookup (`findAnimation.js`): for each item with at least one activity,

1. AA flags on the item or any of its activities (`flags.autoanimations`): `isCustomized` → has an animation;
   `isEnabled: false` or `killAnim` → switched off on purpose. Either way the item is skipped.
2. Otherwise, unless AA's autorec is disabled, the activity names (except "heal"/"summon") and the item name are
   matched against AA's global autorec menus (melee, range, ontoken, templatefx, aura, preset) the same way AA does
   (exact-match entries, then longest label contained in the rinsed name, minus excluded terms). A match → skipped,
   unless the world setting **Include actions Automatic Recognition already animates** is on.

The walkthrough is per item (AA's item-level window), which covers all of the item's activities.

## How it opens AA's window

AA has no public API for its item menu, so the module reads the item sheet's header controls
(`sheet._headerControlButtons()`, which runs the `getHeaderControls*` hooks without rendering the sheet), takes
AA's control (class `aaItemSettings`) and calls its `onClick`. It then waits for `#AA-item-settings` to appear
and to close before moving on.

## API

`game.modules.get("grainserver-animation-setup").api`: `start(actor)`, `findItems(actor, {includeAutorec})`,
`openAnimationWindow(item)`.

## Install

Manifest URL: `https://github.com/graindotpy/foundry-animation-setup/releases/latest/download/module.json`.
Every merge to `main` publishes a release.

## Develop

- `npm test` runs the rule tests in Node.
- `node tests/live/run-live.mjs [instance=as1]` runs the live test on a private Foundry instance from
  FoundryKeeper's `fk-live` tool (see that script's header). It installs AA, Sequencer, socketlib and a JB2A stand-in into that
  instance only.
