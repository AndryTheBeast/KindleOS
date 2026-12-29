Keep your notes and tasks in step with a folder of Markdown files on your computer, such as an Obsidian vault, through kosbridge.

- Each note is a `.md` file.
- The tasks are `- [ ]` lines in **"KindleOS Tasks.md"**, with a due date written the Obsidian Tasks way: a calendar emoji, then the date (2026-12-24).

**To set it up:**

1. On the computer, run `kosbridge sync path/to/your/vault`. The folder is remembered.
2. On the Kindle, open **Settings → Markdown folder** and turn on **Sync**. With no computer connected yet, it is connected there first (see Connect your computer).

A change on either side reaches the other every 5 minutes, and soon after you edit. **Sync now** syncs at once; the page shows the folder, how many notes and tasks, and the last sync.

- When both sides changed the same note, the Kindle’s note stays and the computer’s version becomes a note of its own ("… (from the computer)"), so nothing is lost.
- Nothing is deleted on the computer: a note deleted on the Kindle moves its file into `.kindleos-trash` in the folder.
- A file deleted on the computer puts its note in Recently deleted on the Kindle.
- A note replaced from the computer is kept in its History first.
- A repeating task ticked on the computer is ticked, but its next one is made only when you tick it on the Kindle.

On the computer, `kosbridge sync` (no folder) says which folder is set, and `kosbridge sync --off` stops (the files stay). Hidden files and folders (such as `.obsidian` and `.git`) are left alone. The Kids profile can’t start a sync.
