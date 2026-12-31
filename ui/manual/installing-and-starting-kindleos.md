### Install

1. Download `KindleOS-x.y.z.zip` from the Releases page of `github.com/AndryTheBeast/KindleOS`, or build it as the README there says.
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

To go back to the Kindle’s own home screen:

1. Open quick settings (tap the clock at the right of the bottom bar).
2. Tap **Kindle UI**.
3. Confirm with **Leave**.

KindleOS keeps running in the background (the lock screen still works). To come back, open the **KindleOS** book in the Library, or use KUAL.

To stop KindleOS completely (back to the stock home screen, kernel stopped, stock screensaver back): **KUAL → KindleOS → Stop KindleOS**.

### Start with the Kindle

By default, KindleOS starts when you open it. To have it open by itself after the Kindle restarts (beta):

- **Settings → Advanced → Start with the Kindle**, or **KUAL → KindleOS → Start with the Kindle: on**.
- To undo it, switch it off in the same place.

This writes one small start-up job to the Kindle’s system folder, as other jailbreak tools do. Nothing of Amazon’s is changed.

If something goes wrong, the Kindle still starts as usual: after three starts that didn’t go well, KindleOS stops trying. You can also put an empty file called `NOBOOT` in the `kindleos` folder over USB; KindleOS then doesn’t start by itself.

### Stay on top (beta)

With **Stay on top** on, KindleOS reopens itself whenever the Kindle’s own Home screen appears. Turn it on or off from quick settings (**Stay on top** tile) or **Settings → Advanced → Stay on top**. Choosing **Kindle UI** pauses it until KindleOS starts again. This feature is experimental.

### Updating

**Settings → About → Update KindleOS.** KindleOS looks once a day whether a new version is out, when the Wi-Fi is on anyway, and tells you with a notification. It never installs by itself. The page shows what’s new and how large it is; tap **Update now**.

1. The new version is downloaded, about 12 MB. You can go on using the Kindle, and **Stop** ends it: nothing has changed yet.
2. Each file is checked against a list that KindleOS’s maker has signed. Without the right signature nothing is installed.
3. If a page has something unsaved in it, the update waits until you close that page.
4. A backup is made, then KindleOS starts again by itself: about a minute. Your notes, settings and apps stay as they are.

If the new version doesn’t come up, KindleOS puts the old one back by itself and tells you. The power going off in the middle does no harm: the next start goes on where it was.

- **Look now** asks at once. **Look every day** (on) can be switched off.
- **Go back to KindleOS …** puts the version before the last update back, also without Wi-Fi. If that version can’t read what the newer one keeps, your things go back to that day too: the page says so first, and what came after stays in a backup.
- The update needs 30% battery or the charger, and some free space. The page says when something is missing.
- The question goes to GitHub, where KindleOS is published, and says nothing about you or your Kindle.
- **Updates come by cable** means that this KindleOS was built by hand, without the maker’s key. It is updated as below.

**By cable**

1. In KUAL, choose **KindleOS → Stop KindleOS**.
2. Plug in the Kindle and unzip the new release into the root of the drive, over the old files. Your data lives in `kindleos/data`, `kindleos/config` and `kindleos/backups`, so make a backup first to be safe (see Backup, restore and Copy off the Kindle).
3. Eject the Kindle and open KindleOS again.

If the screens still look old, use **KUAL → KindleOS → Reinstall shell (after an update)**.

### Removing KindleOS

KindleOS is removed by deleting three things from the Kindle drive. Your own files lie inside one of them: the books, documents and pictures you sent to KindleOS or made in it are in `kindleos/user`. So take them out first:

1. In KindleOS, open **Settings → Your files → Before you remove KindleOS** and tap **Take my files out**. All of them go into a folder **KindleOS files** at the top of the Kindle drive, with a fresh backup of your notes, tasks and settings. The Kindle finds the books there too.
2. On the same page, tap **Don’t start by itself**, if it is there. (Or in KUAL: **Start with the Kindle: off**.)
3. In KUAL, choose **Stop KindleOS**.
4. On a computer, by the cable, delete `kindleos/`, `extensions/kindleos/` and `documents/KindleOS.sh`.

If KindleOS doesn’t open any more, copy `kindleos/user` and `kindleos/backups` to your computer before you delete anything. Changed your mind? **Put them back**, on the same page, brings every file to its place again.

A copy of the shell stays in the Kindle’s own system storage; it does nothing once the files above are gone.
