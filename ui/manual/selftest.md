One tap checks every part of KindleOS.

- **Test everything** starts a throwaway copy of KindleOS (empty data, a pretend Kindle, stand-ins for Claude, Gemini, the weather, GitHub and WebDAV), so your own data is never read or changed. It uses every app, widget, setting and button like a person would. It takes over two and a half hours on the Kindle: leave it on its charger. **Stop** ends it.
- The results list what **Failed**, what was **Skipped or not run**, and **All tests**. A button that appeared but was never used counts as a failure too.
- **On this Kindle** is a second list that checks the Kindle itself (FBInk, the front light, Wi-Fi, sleep and the wake-up alarm, the Kindle’s own apps). **Run the automatic Kindle checks** runs the ones that need nothing from you; others ask whether you saw something (**Yes, I saw it** / **No**), or need you to tap them (lock and unlock). In the simulator these are skipped.
- **Save as note** keeps the report in Notes.
- Long test names wrap, so each one can be read whole.

### Remote testing

**Remote testing** lets Claude, on the computer you connected through kosbridge, test this Kindle for you: run the self-test and the Kindle checks, take pictures of the E-Ink screen, open apps and tap through them, read `kosd.log`, and install a new build of KindleOS. You don’t copy files or tap anything; you only look at the pictures.

1. Have kosbridge running on the computer.
2. Turn on **Remote testing**. With no computer connected yet, it is connected there first (see Connect your computer). The question offers **4 hours** (chosen), **8 hours** or **12 hours**, for a long evening or a night of tests; then **Turn on**. **Cancel** or **Back** leaves it off.
3. While it is on, a small antenna shows by the clock in the bottom bar, the Kindle stays awake (closing the cover still locks it), and the battery saver leaves the Wi-Fi on. It turns itself off after the hours you chose, and its row says when (“On until”, and the time); turn it off sooner with the same switch. The next time it is 4 hours again unless you choose otherwise: for 8 or 12 hours awake, leave the Kindle on its charger.

The page shows the computer it listens to and what it did last. Every command is written to `kindleos/logs/kosd.log`. A new build is checked file by file before anything changes; if the new KindleOS doesn’t start within a minute, the old one is put back by itself. Only the paired computer can send commands, and only while the switch is on. Over a USB cable (USBNetwork in KUAL) it works the same way: pair with the computer’s USB address.

Not in the Kids profile.
