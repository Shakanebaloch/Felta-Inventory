# Felta Inventory

An inventory system for equipment: what you own, who has borrowed it, what is broken or being repaired, and a complete history of every change.

It runs on **one computer**, keeps all its data in **one file**, and can only be reached **from that computer**. You do not need an internet connection,
a server, or a database program.

**Guides:** [User Guide](docs/USER-GUIDE.md) (how to use Felta) · [Developer Notes](docs/DEVELOPER.md) (how it is built)

- [What you need](#what-you-need)
- [Starting Felta](#starting-felta)
- [A desktop icon, and starting automatically](#a-desktop-icon-and-starting-automatically)
- [Stopping Felta](#stopping-felta)
- [Your data and backups](#your-data-and-backups)
- [Changing settings](#changing-settings)
- [Forgot your password?](#forgot-your-password)
- [Is it private?](#is-it-private)
- [Moving to another computer, and updating](#moving-to-another-computer-and-updating)
- [If something goes wrong](#if-something-goes-wrong)
- [For developers](#for-developers)

## What you need

- A Windows computer.
- **[Node.js](https://nodejs.org)**, version **22.13 or newer**. Download the **LTS** version and install it with the default options.
  That is the only thing to install. (Felta itself needs no further downloads.)

## How inventory works now

Inventory follows **Set → Coresets → components**:

1. On **Sets**, click **Add Set** and choose a complete-set PDF (for example SpikePrime or EV3).
2. Review the parts Felta extracted from the PDF and save them. Scanned PDFs are read with the built-in OCR — no internet needed.
3. Open the set card and click **Add Coreset** to create the physical kits using those parts.
4. From a coreset row you can view details, edit it, borrow it, report an incident or delete it.
5. **Borrowing & Returns** is one section with **Active Loans** and **Returns** tabs; **Incidents** and **Audit Logs** work as before.

A set cannot be deleted while it still has coresets. The General Inventory list was removed from the interface; existing records and their history are kept in the database.

## Starting Felta

Double-click **`start-felta.bat`**.

A black window opens and, a moment later, Felta opens in your web browser at <http://127.0.0.1:3001>.

- **Keep the black window open while you work.** Closing it stops Felta.
- The first time, Felta prepares its database by itself. Nothing else needs to be set up.
- **First sign-in:** email **`admin@felta.com`**, password **`admin123`**. Felta then asks you to choose your own password
  (you can also do it any time under **Settings**).

Starting it while it is already running is harmless: it just opens the browser to the copy that is running.

## A desktop icon, and starting automatically

Double-click **`install-shortcut.bat`** once. It puts a **Felta Inventory** icon on your Desktop, and asks whether Felta should also start by itself whenever
you sign in to Windows (it then runs minimised, without opening the browser; open <http://127.0.0.1:3001> or use the Desktop icon when you want it).

- To remove the icon(s): double-click **`remove-shortcuts.bat`**. Your data is not touched.
- If you move the Felta folder, run `install-shortcut.bat` again so the icon points to the new place.

## Stopping Felta

Close the black window, or double-click **`stop-felta.bat`** (handy when Felta is running minimised in the background).

## Your data and backups

Everything is in one file: **`database\felta_inventory.db`**. Next to it, `database\.jwt_secret` is the private key that keeps your sign-in secure
(without it you would simply have to sign in again).

**Don't copy `felta_inventory.db` by hand while Felta is running:** the newest data can still be in a separate `-wal` file, and a copy of only the main file would
miss it. Use **Backup & Restore** instead.

### Backup & Restore (in the left menu)

- **Automatic backups:** about every 4 hours while Felta is running, if anything has changed. All are kept for 2 days, then one per day for 30 days.
- **Create backup now** makes one immediately. Backups you make yourself are never deleted automatically.
- **Download** saves a backup to your Downloads folder as a single `.db` file. **Please do this every so often and keep the file on a USB drive or another computer:**
  the automatic backups live on this same computer (in `database\backups`), so they cannot help if it breaks or is lost. Felta reminds you with a note on the bell.
- **Open backups folder** shows the folder in Windows Explorer.
- **Import a backup file** brings in a backup from elsewhere, for example from a USB drive.
- **Restore** goes back to an earlier backup. Felta shows what is inside it next to what you have right now, saves a copy of your current data first (so you can undo
  the restore), replaces your data, and signs you out. **Sign in with the password you had when that backup was made.**
  A file that is damaged, is not a Felta backup, or comes from a different version of Felta is refused, and nothing changes.

## Changing settings

Felta works without any settings. To change one (for example the port, or where backups are kept):

1. Make a copy of the file **`.env.example`** (in the Felta folder) named exactly **`.env`** (a dot, then `env`, no other ending).
   Windows Explorer can be awkward about names that start with a dot, so the easy way is to open a **Command Prompt in the Felta folder**
   (in File Explorer, click the address bar, type `cmd` and press Enter) and type:
   ```
   copy .env.example .env
   notepad .env
   ```
2. In Notepad, remove the `#` in front of the setting you want, change its value, and save.
3. Close Felta and start it again.

The file explains every setting. The ones people actually change:

| Setting | What it does | Standard |
|---|---|---|
| `PORT` | The port Felta uses. Change only if another program already uses 3001. | `3001` |
| `FELTA_BACKUP_DIR` | Where backups are kept, e.g. `D:\FeltaBackups` for another drive. | the `database\backups` folder |
| `FELTA_AUTO_BACKUP` | `0` switches the automatic backups off (not recommended). | on |

Write settings as `NAME=value` with no spaces around the `=`.

## Forgot your password?

Felta has no "forgot password" page, because the only way to reset it is to be at this computer. Open a Command Prompt in the Felta folder and run:

```
node database\reset_password.js
```

It asks for a new password (typing is hidden) and updates the account.

## Is it private?

Yes.

- Felta listens only on this computer (`127.0.0.1`). Other computers on your network cannot reach it, and it refuses any request that was not addressed to this computer.
- Everything needs a sign-in. After 10 wrong passwords in a row, signing in pauses for 5 minutes.
- Passwords are stored scrambled (not readable), and every change is recorded in the Audit Logs.

## Moving to another computer, and updating

**To move Felta to a new computer:** on the old one, open **Backup & Restore** and **Download** the newest backup. On the new one, install Node.js, unzip Felta, start it,
open **Backup & Restore**, **Import a backup file**, then **Restore** it. Sign in with the password you had when the backup was made.

**To update to a newer version of Felta:** close Felta. Keep the whole **`database`** folder (your data, key and backups). Replace everything else with the files of the new version.
Start Felta again.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Felta Inventory needs Node.js" | Install Node.js from <https://nodejs.org> (LTS), then double-click `start-felta.bat` again. |
| "needs Node.js 22.13 or newer" | Your Node.js is too old. Install the current LTS version from <https://nodejs.org>. |
| "Port 3001 is being used by another program" | Close that program, or give Felta another port: set `PORT=3002` in `.env` (see [Changing settings](#changing-settings)). |
| "Felta Inventory is already running" | It is. The browser is simply being opened to the running copy. |
| The window flashes and disappears | Open a Command Prompt in the Felta folder, run `start-felta.bat`, and read what it prints. |
| "has not been built yet" | You have an incomplete copy of the folder. It must include the `dist` folder. |
| "Too many failed sign-in attempts" | Wait the number of minutes it says, then try again. |
| "Your session has expired" | Just sign in again. |
| A message in a red box | Felta explains what it refused and why (for example "Only 3 serviceable units are available"). Read it, adjust, try again. |

## For developers

```
npm install        # once, to get the build tools
npm run dev        # development server with live reload
npm run build      # build the app into dist/
npm start          # run the standalone server (like start-felta.bat, without the checks)
npm run release    # build a clean package to hand to a client (release\Felta-Inventory-<version>.zip)
```

Architecture, the rules that matter when changing things (stock model, database changes, backups), how to hand over a release, and the list of known loose ends are in
**[docs/DEVELOPER.md](docs/DEVELOPER.md)**. The settings are documented in **[.env.example](.env.example)**.
