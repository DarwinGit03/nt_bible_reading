# MBC 2027 New Testament Reading Plan

A responsive, single-page reading calendar for Maranatha Baptist Church. The app schedules one New Testament chapter on weekdays during 2027 and leaves weekends open for reflection or catch-up.

## Features

- Responsive calendar for desktop, tablet, and phone screens.
- 260 weekday reading checkboxes, with monthly navigation and progress totals.
- Saves each participant's reading checkmarks and name in that browser's local storage.
- Optional participant sync that sends a device ID, name, and completed chapter count to a Google Apps Script web app.
- A first-visit help dialog that stops appearing after a name is saved in the browser.

Reading checkmarks stay in the browser. The Google Sheet receives the participant name and summary count when **Save participant update** is pressed; it does not receive individual dates or checkmarks.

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

Do not put a formula in F2 or fill formulas down column F. The Apps Script writes the percentage to that column. Clear any existing broken `#REF!` formula there.

### Configure Apps Script

1. Open the spreadsheet and choose **Extensions → Apps Script**. A spreadsheet-bound script is easiest to manage.
2. Add the `doPost` code for this project to `Code.gs`.
3. Set `SPREADSHEET_ID` to the exact text between `/d/` and `/edit` in the intended spreadsheet URL. IDs are case-sensitive; copy and paste the value instead of retyping it.
4. Set `SHEET_NAME` to `Participants`.
5. Save the script, then choose **Deploy → New deployment → Web app**.
6. Set **Execute as** to your Google account and **Who has access** to **Anyone** if visitors must sync without signing in. Deploy and complete Google's authorization prompt for your own script.
7. Copy the deployed web app URL ending in `/exec` into `TRACKER_URL` in `index.html`.
8. If you change Apps Script after deployment, edit the deployment and select **New version**, then deploy it. Saving the editor alone does not update the deployed web app.

Keep the spreadsheet ID in Apps Script and the spreadsheet open in your browser identical. A successful response from the endpoint is not a visual check of whichever spreadsheet tab happens to be open.

### Connect AppSheet (optional)

If AppSheet is also used, open **Data → Tables → Participants → View source**. Confirm that the source URL contains the same spreadsheet ID configured in `Code.gs`, and that the worksheet/tab is `Participants`. AppSheet and the static web page are separate clients; they only show the same records when they use the same spreadsheet and the app has synced.

## Troubleshooting

- **The sheet stays empty:** compare the full spreadsheet ID in its URL with `SPREADSHEET_ID` in Apps Script character by character, including uppercase `I` versus lowercase `l`. Then confirm the deployed `/exec` URL in `TRACKER_URL` belongs to the script containing the current code.
- **The endpoint reports an illegal spreadsheet ID:** the ID is mistyped, incomplete, or the script account cannot open that spreadsheet. Copy the ID from the intended sheet and authorize the script as an account that can edit it.
- **The endpoint reports that the tab is missing:** check that the bottom tab is named exactly `Participants` (no extra spaces).
- **App says “Request submitted”:** the browser uses `mode: 'no-cors'`, so it cannot read the Apps Script response. This message means the browser sent the request; verify the sheet or test the endpoint response separately.
- **Progress differs from the number of checked boxes:** the sheet stores only a summary count on sync. Press **Save participant update** again after changing checkmarks.
- **`#REF!` in Progress %:** remove the broken formula in F2; the script writes a numeric percentage and formats it as a percent.

## Project files

- `index.html` — page markup, responsive CSS, calendar generation, browser storage, and tracker request.
- `Code.gs` — Apps Script endpoint source. If it is not present in this folder, it is maintained in the Google Apps Script project and must be edited there.
- `README.md` — setup and troubleshooting guide.
