# MBC 2027 New Testament Reading Plan

A responsive, single-page reading calendar for Maranatha Baptist Church. The app schedules one New Testament chapter on weekdays during 2027 and leaves weekends open for reflection or catch-up.

## Features

- Responsive calendar for desktop, tablet, and phone screens.
- 260 weekday reading checkboxes, with monthly navigation and progress totals.
- Saves each participant's reading checkmarks and name in that browser's local storage.
- Optional participant sync that updates the overall chapter count and current reading location in Google Sheets.
- Book-by-book look-forward prompts and completion reflections, saved as one row per participant and book.
- A **Book notes** editor to review or update the look-forward note and reflection for any New Testament book.
- A reading pace reminder that compares completed chapters with the weekday plan through today.
- Top-level summaries for chapter count, completed books, and participant name on both reading pages, plus a modal with chapter counts and percentage bars for each book across both reading plans.
- A **Customize plans** page for dated daily or weekday book reading schedules; customized-plan chapters count toward the same 260-chapter total.
- A first-visit help dialog that stops appearing after a name is saved in the browser.

Reading checkmarks stay in the browser. After a participant name has been saved, checking or unchecking a chapter automatically submits the latest summary count and book progress to Google Sheets. Individual daily checkmarks remain private in that browser. The **Participants** tab stores overall progress, the latest checked book/chapter, and the most recently used reading plan (`Yearly plan` or `Customized plan`). The **Book Reflections** tab stores one row per started book, including the participant's look-forward note, completion date, reflection, and book progress. The **Save participant update** button can still send the current information manually.

The **Customize plans** page is available at `/nt_bible_reading/other_plan/`. It uses the same browser storage as the main calendar. Participants can add books with a daily or weekday rhythm and mark each dated chapter complete in its own month calendar. Daily plans leave Sunday for reflection; weekday plans leave the weekend for reflection or catch-up. A completed-books section lists books whose chapters are all finished. Chapter counts are combined by book and chapter, so a chapter read in both plans counts only once toward the 260 New Testament chapters. If a participant name is saved, changes from this page also sync to the same Google Sheet.

Before a participant starts a book in the app, checking a chapter opens a look-forward prompt if that book has no saved answer yet. When all chapters in that book are checked, the app asks for a reflection. The **Book notes** button beside **How it works** lets participants choose any book and review or update both answers. Notes are saved locally first and sent with the next tracker update. Clearing a chapter clears that book's completion date but keeps its saved notes.

## Run locally

There is no build step or package installation. Serve this folder from XAMPP, or use another local web server. With XAMPP, place the folder under `htdocs` and open:

```text
http://localhost/nt_bible_reading/
```

Use the same browser and site address to keep seeing the same local progress. Browser storage is separate for different browsers, devices, and origins.

## Google Sheets participant tracker

The sync flow has two parts:

1. `index.html` posts JSON to the deployed Apps Script web app URL in `TRACKER_URL`.
2. The Apps Script `doPost` function writes or updates the device's row in the configured spreadsheet's `Participants` tab.

The administrator dashboard is served from the `admin/` folder. When this project is hosted at `/nt_bible_reading/`, open `/nt_bible_reading/admin/`. It reads participant totals, latest reading location, and book notes from the same Apps Script deployment.

### Configure the spreadsheet

Create a Google Sheet with a tab named exactly `Participants`. Use these headers in row 1:

| Column | Header | Value |
| --- | --- | --- |
| A | Device ID | Stable browser-generated ID used to find the participant row |
| B | Name / Nickname | Name entered in the app |
| C | Date Joined | First successful sync date |
| D | Completed | Count of completed weekday chapters, from 0 to 260 |
| E | Last Updated | Date of the latest sync |
| F | Progress % | Completed divided by 260 |
| G | Current Book | Book containing the latest checked reading |
| H | Current Reading | Latest checked chapter |
| I | Progress Data Version | Version used to sync completed chapter numbers |
| J | Reading Plan Type | Most recently used plan: yearly or customized |
| K | Current Plan Schedule | Saved date/book/chapter schedule for customized-plan pace status |
| L | Current Plan Active | Yes when a customized plan is active; No when all customized plans are paused or removed |

Do not put a formula in F2 or fill formulas down column F. The Apps Script writes the percentage to that column. Clear any existing broken `#REF!` formula there. The script sets the header row to the listed columns when it runs; existing data rows are kept.

The script creates a second tab named exactly `Book Reflections` if it does not exist. Its header row is:

| Column | Header |
| --- | --- |
| A | Device ID |
| B | Name / Nickname |
| C | Start Date |
| D | Book |
| E | Chapters Completed |
| F | Completed Date |
| G | Look Forward |
| H | Reflection |
| I | Last Updated |
| J | Progress % |
| K | Completed Chapter Numbers |
| L | Reading Rhythm |

Progress updates upsert by Device ID and Book, so repeated syncs update that book's row instead of adding duplicates.

### Configure Apps Script

1. Open the spreadsheet and choose **Extensions → Apps Script**. A spreadsheet-bound script is easiest to manage.
2. Copy the code from this folder's `Code.gs` into the Apps Script project's `Code.gs` file. The script opens the spreadsheet by the ID in `SPREADSHEET_ID`, so the Apps Script project does not need to be bound to the sheet.
3. Save the script. Confirm `SPREADSHEET_ID` matches the exact ID in the intended Google Sheet URL and that it has a `Participants` tab with the headers above; the script creates `Book Reflections` automatically on the first update.
4. Open **Deploy → Manage deployments**, edit the existing web app deployment, select **New version**, and deploy. If there is no deployment, create a **Web app** deployment.
5. Set **Execute as** to your Google account and **Who has access** to **Anyone** if visitors must sync without signing in. Complete Google's authorization prompt for your own script.
6. Keep the deployed `/exec` URL in `TRACKER_URL` in `index.html`. If the URL changes, update this constant.
7. After every Apps Script edit, deploy a new version; saving the editor alone does not update the deployed web app.

### Configure the admin dashboard

1. Copy the current `Code.gs` from this project into the Apps Script project used by `TRACKER_URL`.
2. In Apps Script, open **Project Settings** and add a Script Property named `ADMIN_ACCESS_KEY`. Set its value to a long, unique password that is not used anywhere else. Do not put the key in `index.html`, `admin/index.html`, or a public repository.
3. Deploy the Apps Script changes as a **New version** of the existing web app. Keep **Execute as** set to the spreadsheet owner and access set to **Anyone** so the public reading tracker can continue sending updates. The admin list itself requires the Script Property key.
4. Open `/nt_bible_reading/admin/` on your site and enter the admin key. The dashboard shows each participant's chapter total, percentage, pace status, most recently used reading plan, current book/chapter, last update, and saved book notes. Admins can delete one book record or delete a participant together with all of that participant's book records.
5. A successful sign-in lasts 30 minutes in that browser tab. Refreshing the page keeps the current session and countdown; after expiry, sign in again. The admin key is held in that tab's session storage until sign out, expiry, or the tab session ends.
6. The Apps Script deployment URL is public, but list requests without the correct key return no participant records.

The admin list endpoint uses JSONP because Apps Script ContentService does not provide a configurable CORS response for this static page. The key is sent to the Apps Script URL during the request, so use a unique key and rotate it in Script Properties if it is exposed. Do not share an admin browser session with others.

The plan type updates whenever a participant syncs from either page: activity on the main calendar records `Yearly plan`, and activity on **Customize plans** records `Customized plan`. Customized-plan status compares the participant's completed chapters against the saved plan schedule through today. Deleting a book record removes it from the spreadsheet; a later sync can add it again if the participant's browser still has that book progress saved locally.

Keep `SPREADSHEET_ID` in `Code.gs`, the spreadsheet ID used by the deployed `/exec` endpoint, and the spreadsheet open in your browser identical. A successful response from the endpoint is not a visual check of whichever spreadsheet tab happens to be open.

### Connect AppSheet (optional)

If AppSheet is also used, open **Data → Tables → Participants → View source**. Confirm that the source URL contains the same spreadsheet ID configured in `Code.gs`, and that the worksheet/tab is `Participants`. AppSheet and the static web page are separate clients; they only show the same records when they use the same spreadsheet and the app has synced.

## Troubleshooting

- **The sheet stays empty:** compare the full spreadsheet ID in its URL with `SPREADSHEET_ID` in Apps Script character by character, including uppercase `I` versus lowercase `l`. Then confirm the deployed `/exec` URL in `TRACKER_URL` belongs to the script containing the current code.
- **The endpoint reports an illegal spreadsheet ID:** the ID is mistyped, incomplete, or the script account cannot open that spreadsheet. Copy the ID from the intended sheet and authorize the script as an account that can edit it.
- **The endpoint reports that the tab is missing:** check that the bottom tab is named exactly `Participants` (no extra spaces).
- **App says “Request submitted”:** the browser uses `mode: 'no-cors'`, so it cannot read the Apps Script response. This message means the browser sent the request; verify the sheet or test the endpoint response separately.
- **Progress differs from the number of checked boxes:** checkmarks are saved locally right away, then the latest summary count is submitted automatically after a short pause. The browser uses `mode: 'no-cors'`, so confirm the value in the Participants sheet if the status is uncertain.
- **Book data does not appear:** confirm `Code.gs` was copied into the bound script and the deployment was updated to a new version. `Book Reflections` is created by the script after its first successful request.
- **`#REF!` in Progress %:** remove the broken formula in F2; the script writes a numeric percentage and formats it as a percent.

## Project files

- `index.html` — page markup, responsive CSS, calendar generation, browser storage, and tracker request.
- `Code.gs` — Apps Script endpoint source. Copy its contents into the spreadsheet-bound Apps Script project and deploy a new version after changes.
- `README.md` — setup and troubleshooting guide.
