---
category: Around the table
audience: GM
---

# Animation Setup

Walks you through every action on a character or monster that has no Automated Animations animation yet, opening the animation window for each one in turn.

## What it's for

Automated Animations plays a JB2A animation when someone attacks, casts a spell or uses a feature, but only if it knows which animation to use. Many actions get one automatically from its Global Automatic Recognition list. The rest stay silent until you open each item, find the Automated Animations button and pick something. On a creature with a dozen actions, that's a lot of clicking.

This module finds the ones with nothing set up and hands them to you one after another.

## When to use it

- After importing a new monster or building a new character.
- When a player levels up and gets new spells or features.
- Any time you want to check that a creature's actions all have animations.

It needs the **Automated Animations** module (with Sequencer and your JB2A module, as usual). It works on Foundry v13 and v14.

## How to use it

1. Open the actor's sheet.
2. Click the **⋮** (three dots) button at the top of the sheet and choose **Set up missing animations**.
3. A window lists the actions that have no animation yet. Click **Start**.
4. Automated Animations' window opens for the first action, and a small **Animation setup** panel shows which one you're on (for example "1 of 5") and what's next.
5. Pick an animation in Automated Animations' window as you normally would, then close it. The window for the next action opens straight away.
   - On Foundry v14, press **Save** in that window before you close it. If you forget, Automated Animations asks whether to discard your changes; answer **No** to go back and save them.
   - Don't want an animation for this one? Just close the window (or press **Next** on the panel) to skip it.
6. When you've been through them all, a message tells you how many now have an animation and how many are still without one.

Press **Stop** on the panel (or close the panel) to end early. The Automated Animations window that's open stays open, so you can finish that one.

### What counts as "no animation"

An action is skipped if:

- you've already set up an animation for it in Automated Animations (on the item, or on one of its activities);
- you've switched its animation off in Automated Animations on purpose; or
- Automated Animations' Global Automatic Recognition already matches its name (for example, "Longsword" matches the "Sword" entry), so it already animates.

On Foundry v14, Automated Animations ignores animations that were set up long ago in a very old version of it. Those actions don't animate any more, so they show up here again.

Items that can't be used, like loot or a backpack, are never included.

Players who own a character can use it too, unless Automated Animations is set to hide its menus from players.

## Settings

Under **Configure Settings → [Grainserver] Animation Setup**:

- **Include actions Automatic Recognition already animates** (off by default). Turn it on to also walk through actions that already get an animation from the Global Automatic Recognition list, so you can give them one of their own.
