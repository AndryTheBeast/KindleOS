### Install

1. Build `KindleOS-x.y.z.zip` as the README of `github.com/AndryTheBeast/KindleOS` says, or download it from its Releases page once there is one.
2. Plug the Kindle into your computer.
3. Unzip the archive into the **root** of the Kindle drive. You get three things: the folder `kindleos/`, the folder `extensions/kindleos/` and the file `documents/KindleOS.sh`.
4. Make sure FBInk is on the Kindle (see Before you start).
5. Eject the Kindle.

### Open KindleOS

Use either way:

- **From the Library:** open the book called **KindleOS**, the same way you open KindleForge apps.
- **From KUAL:** choose **KindleOS → Open KindleOS**.

The first launch installs the shell, which takes a few seconds.

### First launch: the setup assistant

The first time, a short setup assistant opens:

1. **Welcome to KindleOS.** Tap **Get started**.
2. **What should we call you?** Type your name (used in greetings). Tap **Continue**.
3. **Pick a look.** Choose **Paper** (black on white, like a page), **Ink** (white on black, great at night) or **Contrast** (bold and extra sharp). You can change it later in Settings.
4. **Where are you?** Search for your city, for the weather on Home and the lock screen, and for your time zone. You can **Skip** this.
5. **Your lock screen.** Type your **Name label**, for example "My Kindle". It is shown on the lock screen like a name label.
6. **All set.** Tap **Start using KindleOS**.

To run the assistant again later: **Settings → Advanced → Run setup again**.

### Leaving KindleOS and coming back

To go back to the Kindle's own home screen:

1. Open quick settings (tap the clock at the right of the bottom bar).
2. Tap **Kindle UI**.
3. Confirm with **Leave**.

KindleOS keeps running in the background (the lock screen still works). To come back, open the **KindleOS** book in the Library, or use KUAL.

To stop KindleOS completely (back to the stock home screen, kernel stopped, stock screensaver back): **KUAL → KindleOS → Stop KindleOS**.

### Start with the Kindle

By default, KindleOS starts when you open it. To have it open by itself after the Kindle restarts (beta):

- **Settings → Advanced → Start with the Kindle**, or **KUAL → KindleOS → Start with the Kindle: on**.
- To undo it, switch it off in the same place.

This writes one small start-up job to the Kindle's system folder, as other jailbreak tools do. Nothing of Amazon's is changed.

If something goes wrong, the Kindle still starts as usual: after three starts that didn't go well, KindleOS stops trying. You can also put an empty file called `NOBOOT` in the `kindleos` folder over USB; KindleOS then doesn't start by itself.

### Stay on top (beta)

With **Stay on top** on, KindleOS reopens itself whenever the Kindle's own Home screen appears. Turn it on or off from quick settings (**Stay on top** tile) or **Settings → Advanced → Stay on top**. Choosing **Kindle UI** pauses it until KindleOS starts again. This feature is experimental.

### Updating

KindleOS updates itself from the files on the Kindle drive:

1. In KUAL, choose **KindleOS → Stop KindleOS**.
2. Plug in the Kindle and unzip the new release into the root of the drive, over the old files. Your data lives in `kindleos/data`, `kindleos/config` and `kindleos/backups`, so make a backup first to be safe (see Backup, restore and Copy off the Kindle).
3. Eject the Kindle and open KindleOS again.

When the shell's version has changed, KindleOS copies the new shell into place by itself, and an open KindleOS loads itself again without leaving the screen. If the screens still look old, use **KUAL → KindleOS → Reinstall shell (after an update)**.

### Removing KindleOS

There is no uninstall command yet. To take KindleOS off:

1. In KUAL, choose **Start with the Kindle: off** (it takes the start-up job away), then **Stop KindleOS**.
2. Copy `kindleos/backups` to your computer if you want to keep your data.
3. Delete `kindleos/`, `extensions/kindleos/` and `documents/KindleOS.sh` from the Kindle drive.

A copy of the shell stays in the Kindle's own system storage; it does nothing once the files above are gone.
