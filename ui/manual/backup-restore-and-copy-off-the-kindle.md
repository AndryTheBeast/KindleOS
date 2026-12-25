**Settings → Backup & restore.**

- **Back up now** saves your settings and every app's data (notes, tasks, events, habits, journal and more) to a file in the `kindleos/backups` folder. API keys, passwords and tokens are never included.
- **Back up every day** takes a backup each day and keeps the last 7 automatic ones.
- **Backups** lists them (Manual, Automatic, Before a restore). Tap one for **Restore this backup** or **Delete**.

**To restore a backup:**

1. Tap the backup in the list.
2. Choose **Restore this backup**.
3. Confirm with **Restore**.

A restore always saves what you have now first (as a "Before a restore" backup), so you can undo it. A damaged file, or one that isn't a KindleOS backup, is refused before anything is changed. You can also copy the backup files to a computer over USB.

### Copy off the Kindle

Keep a copy of each backup somewhere safe, so losing the Kindle doesn't lose your notes and journal.

1. Open **Settings → Backup & restore → Copy off the Kindle**.
2. Under **Where**, choose **WebDAV** or **GitHub**.
   - **WebDAV** (Nextcloud, ownCloud, most NAS boxes): the **Folder address** (it must start with `https://`), the **User** and the **Password** (an app password is best). Each backup is saved as its own file.
   - **GitHub**: make a **private** repository, then a fine-grained token with "Contents: read and write" for that repository only. Type the **Repository** (owner/name) and the **Token**. Each copy updates `kindleos/backup.json`; the repository's history keeps every version. Public repositories are refused.
3. Leave **Copy each new backup** on: it tries again every hour until it works.
4. Tap **Copy the newest backup now** to try it.

The page shows when the last copy went out, or why the last try failed. A failed copy also appears in Notifications. The password or token stays on this Kindle (`config/secrets.json`): it is never in a backup, never shown again, and only sent to the server you set. **Forget it** removes it.
