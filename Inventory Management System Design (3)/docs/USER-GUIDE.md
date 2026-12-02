# Felta Inventory — User Guide

This guide explains how to use Felta day to day, and how its numbers work.
For installing and starting Felta, see **README.md**.

- [The big picture](#the-big-picture)
- [Signing in, and your password](#signing-in-and-your-password)
- [Inventory](#inventory)
- [Borrowing & Returns](#borrowing--returns)
- [Incidents, Repairs & Replacements](#incidents-repairs--replacements)
- [How the stock numbers add up](#how-the-stock-numbers-add-up)
- [Dashboard and the bell](#dashboard-and-the-bell)
- [Audit Logs](#audit-logs)
- [Searching, printing and exporting](#searching-printing-and-exporting)
- [Backup & Restore](#backup--restore)
- [Common situations](#common-situations)

---

## The big picture

Felta keeps track of your equipment and what happens to it:

| Part of Felta | What it is for |
|---|---|
| **Sets** | Upload a complete-set PDF, review its parts, then create the physical coresets in your kit. |
| **Borrowing & Returns** | Who has borrowed a coreset, when it is due back, and recording its return. |
| **Incidents & Repair** | Reporting broken, damaged or lost equipment, sending it for repair, or requesting a replacement. |
| **Audit Logs** | An automatic history of every change, who made it and when. You cannot edit it. |
| **Backup & Restore** | Safe copies of all your data. |

Everything you do is saved immediately. There is no "Save all" step.

## Signing in, and your password

Sign in with your email and password. Use **Sign out** (bottom of the left menu) when you leave the computer.

The first time, the password is `admin123` and a yellow bar reminds you to change it. Do that right away:
**Settings → Change Password**. Choose something only you know (at least 6 characters).

Felta has no "forgot password" page. If you forget it, ask whoever set Felta up, or see *Forgot your password?* in README.md.
After 10 wrong passwords in a row, signing in pauses for 5 minutes.

## Inventory

Inventory follows one workflow: **Set → Coresets → components**.

### Adding a set from a PDF

1. Click **Add Set** and choose a complete-set parts-list PDF (for example `Spikeprime.pdf` or `EV3.pdf`).
2. Felta reads the parts list. PDFs with a text layer are read directly; scanned PDFs are read with the built-in OCR, which takes longer.
   Quantities such as `10x Cross axle`, `10 × Cross axle`, `Qty 10 Cross axle`, `10 pcs Cross axle` and a separate Qty column are recognised.
3. **Review the extracted parts.** Tick the rows to include, and correct any name, quantity or category that OCR misread. You can add or remove rows here.
4. Click **Save set & parts**. The set appears as a card on the Inventory page.

If no parts are found, Felta says so instead of spinning forever. Choose **Try OCR on all pages** to read the PDF as images, or
**Enter parts manually** to fill in the list yourself. **Cancel** stops the current scan. OCR is offline, English-only and can take
a minute on long documents.

The original PDF is saved with the set (and included in backups). Click **PDF** on a card to download it again.

### Adding coresets

Click a set card to open it. The **Add Coreset** form is built from that set's parts list: choose which parts to include, then enter the
coreset label, location, accountable person and acquisition date. Each physical coreset gets an ID like `CS-0001`, and its components
get `CS-0001-01`, `CS-0001-02`, and so on.

The coreset table has these actions:

- **View Full Details** — label, location, status and component list;
- **Edit** — change the coreset's own details;
- **Borrow** — lend the whole coreset and record who borrowed it;
- **Report Incident** — report damage or loss against that coreset;
- **Delete** — remove the coreset (refused if it has loan or incident history).

The **Completion** column is automatic: a coreset is **Complete** only when every component is *Serviceable* and *Available*.

### Deleting a set

A set can only be deleted when it has **no coresets**. Delete its coresets first. This rule prevents accidentally wiping physical kit records.

## Borrowing & Returns

### Lending something

Click **Log Borrow** (or use **Borrow** on a coreset row). Enter the **Property No.** — it must already exist — and the borrower's name. Contact, purpose and dates are filled in sensibly if you leave them (borrowed today, due in 7 days).

Felta checks that it makes sense:

- you cannot lend **more than the serviceable units** you have ("Only 7 serviceable units are available");
- a core set or component that is already out, in repair, or not serviceable cannot be lent;
- the due date cannot be before the borrow date.

While something is out, it leaves your stock: lending 3 of 10 serviceable sensors shows **7 serviceable, 7 total** until they come back.

### Active and Overdue

A loan is **Active** until its due date passes, then it becomes **Overdue** automatically. Overdue loans are highlighted and appear on the bell.

### Following up an overdue loan

Click **Follow Up** on an overdue loan. Write the message, choose how you contacted the borrower (*Personal Notice, Email, SMS / Text,
Phone Call*) and click **Log Follow-Up**. Earlier follow-ups for that loan are listed in the same window.

> Felta **records** follow-ups; it does not send emails or text messages itself.

### Returning

Click **Return** (Active and Overdue loans both have it). Choose the date and the condition on return (*Good, Minor Damage, Damaged,
Incomplete*) and add notes. The units go straight back into serviceable stock.

> If something comes back **damaged**, Felta still puts it back as serviceable. Log an incident for it
> (see below) so it is taken out of service until it is fixed.

A loan can only be returned once.

### Correcting a mistake

You can edit the borrower, contact, purpose, dates and notes. **The item and quantity of a loan cannot be changed**, because the stock was
adjusted when the loan was logged. To correct them, **return the loan, then log a new one**.
Once returned, a loan is a closed record, and only its notes can be edited.

## Incidents, Repairs & Replacements

This page has three tabs that work together.

### Incidents — "something happened to this equipment"

Click **Add Incident**, or use **Log Incident** in an Inventory row's ⋮ menu. Choose:

- the **Property No.** (it must exist), the **Quantity Affected**, and what happened (*Physical Damage, Water Damage, Power Failure,
  Mechanical Failure, Loss / Missing, Other*);
- the **Condition** (*Broken, Defective, Under Repair, Lost*);
- the **Status**: *Repairable*, *For Replacement*, *Under Repair* or *Resolved*.

**Reporting an incident takes those units out of "Serviceable"** — straight away — so nobody can borrow broken equipment:

- *Repairable* or *Under Repair* moves them to **For Repair**;
- *For Replacement* moves them to **For Replace**.

You cannot report more units than are serviceable ("Only 3 serviceable units are available…").

When it is sorted out, click **⋮ → Mark Resolved** (with notes). **The units go back into Serviceable.**
Resolving twice is not possible, so stock can never be counted twice.

### Repairs — "this is being fixed"

From an incident, click **⋮ → Log Repair**. The form is filled in from the incident and linked to it. Add the technician or shop, a priority
(*Urgent, Normal, Low*) and an estimated return date. The statuses are *Pending Pickup → In Progress → Completed*.

- Filing the repair moves the incident to **Under Repair**.
- **Completing the repair resolves the incident** and returns its units to serviceable stock — as long as no other repair or replacement
  for that incident is still open.
- A repair that belongs to an incident always uses the incident's item and quantity.

You can also log a repair with no incident (**Add Repair Record**, or **Log for Repair** on an Inventory row). It then takes the units out of
service by itself while it is open, and gives them back when it is **Completed**.

### Replacements — "this must be replaced"

From an incident, click **⋮ → Request Replacement**. The statuses are *Waiting for Replacement → Completed*.
Clicking the green **Complete Replacement** button on a replacement record marks it *Completed* and returns its units to
serviceable stock. Replacement records are no longer deleted from the row — completed ones stay as history.

- It moves the incident to **For Replacement**.
- **Completing it** (the new units have arrived) resolves the incident and puts the units back into serviceable stock. The total stays the
  same: the new units replace the broken ones.

### Core sets and components

Incidents and repairs on a core set or component are recorded and linked, but they do **not** change the component's condition or status
by themselves. After a repair, open the set and **edit the component** (its condition and status) so the set shows *Complete* again.

## How the stock numbers add up

For every item, the same rule always holds:

> **Total = Serviceable + For Repair + For Replace**

Things that move units around:

| What you do | Serviceable | For Repair | For Replace | Total |
|---|---|---|---|---|
| Lend 3 units | −3 | | | −3 |
| Those 3 come back | +3 | | | +3 |
| Report 2 broken units as *Repairable* | −2 | +2 | | no change |
| …and mark that incident *Resolved* | +2 | −2 | | no change |
| Report 1 lost unit as *For Replacement* | −1 | | +1 | no change |
| …and complete its replacement | +1 | | −1 | no change |
| Edit the item and type new counts | as typed | as typed | as typed | as typed |

**A worked example.** You own 10 sensors: 10 serviceable, total 10.

1. A class borrows 3 → **7 serviceable, total 7**.
2. Two sensors are damaged: *Add Incident*, quantity 2, *Repairable* → **5 serviceable, 2 for repair, total 7**.
3. The class returns the 3 → **8 serviceable, 2 for repair, total 10**.
4. The repair shop returns the 2 → *Mark Resolved* → **10 serviceable, total 10**.

Felta refuses anything that would make a number impossible (lending units you don't have, a negative count, a total that doesn't add up).

## Dashboard and the bell

The **Dashboard** is a summary, not something you fill in:

- **Total Incidents Recorded** — all incidents, with this month compared with last month.
- **Broken Items / Defective Items** — units in incidents that are not yet resolved, by condition.
- **Items Surrendered** — units in replacement requests that are not yet completed.
- **Repair Required / Replacement Required / Critical Priority** — open repairs, open replacement requests, and open *Urgent* repairs.
- **Activity Trends** — incidents reported and repairs filed on each of the last 7 days.
- **Recent Audit Activity** — the latest changes.

The **bell** in the top corner lists what needs attention right now, and clears itself when you fix the problem:

- loans that are **overdue**;
- **urgent repairs** that are still open;
- items that are **out of stock** or **low on stock**;
- backup reminders (no backup yet, backups out of date, or "keep a copy somewhere else").

Click an entry to go to the right page.

## Audit Logs

Every change is written to the **Audit Logs** automatically: adding, editing or deleting records, borrowing and returning, incidents,
repairs, replacements, sign-ins (including failed ones), password changes, and backups.

- The **eye** shows the full entry, including the record **before** and **after** the change.
- Filter by **module**, **status** (*Success, Warning, Failure*) and **date**, or search by audit ID, action, item, property number or person.
- The newest entries load first; click **Show 100 more** for older ones.

Nobody can edit or delete audit entries, and a change is never saved without its entry.

## Searching, printing and exporting

- **Search** boxes find text anywhere in the row (type several words to narrow it down). The **dropdowns** filter by category, status and so on.
  **Clear** resets everything.
- **Print Sheet** (Inventory) prints exactly what is on screen, in landscape, without the buttons.
- **Export CSV** saves what is on screen as a spreadsheet file you can open in Excel. Filters apply: export a filtered view and you get only those rows.
  Audit Logs exports everything matching your filters, not just the page you can see.

## Backup & Restore

Open **Backup & Restore** in the left menu. In short:

- Felta saves a backup **automatically** about every 4 hours while it is running, whenever something has changed.
- **Create backup now** makes one yourself. **Download** saves a copy to your Downloads folder.
- **Every so often, download a backup and keep it on a USB drive or another computer.** The automatic backups live on this same
  computer, so they cannot help if it breaks or is lost.
- **Restore** goes back to an earlier backup. It shows what is in the backup next to what you have now, saves your current data first (so you
  can undo it), and signs you out. Sign in with the password you had *when that backup was made*.

Full details are in README.md.

## Common situations

**"I added an item by mistake."** Open its ⋮ menu and choose **Delete**. If you only mistyped something, use the pencil to edit it instead.

**"I can't delete an item."** It is on loan. Return the loan first.

**"The numbers in an item don't add up."** Felta won't save counts where *Total* differs from *Serviceable + For Repair + For Replace*. Fix the four numbers.

**"I lent the wrong item."** Return that loan (any condition), then log a new loan for the right item.

**"Someone returned equipment late."** Just click **Return**. It is recorded as returned on the date you choose; the loan stays in the history.

**"Equipment was lost for good."** Report an incident with the condition *Lost* and the status *For Replacement*. If it is replaced, file and complete a
replacement. If it will not be replaced, edit the item afterwards and reduce its counts, after marking the incident resolved.

**"Where did my units go?"** Check the three counts on the item (*Serviceable, For Repair, For Replace*), then Borrowing & Returns for units that are out on loan
(those leave the Total while they are away), and the item's entries in the Audit Logs.

**"I restored a backup and my newest work is missing."** That is what restoring does: everything after the backup was made is replaced. Your data from just
before the restore was saved automatically as a *Before a restore* backup. Restore *that* one to undo it.
