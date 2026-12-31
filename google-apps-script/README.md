# Website forms and Google Sheets

The website has no backend for its forms. Each form posts to one Google Apps Script web app ([Code.gs](Code.gs)), which adds a row to a private Google Sheet. The same script keeps the profile of each signed-in website user.

## Tabs and columns

| Tab | Columns | Written by |
| --- | --- | --- |
| `Customer Leads` | Timestamp, Name, Email, Phone, City, Vehicle type, Vehicle model, Connector, Requirements, Consent, Source, Status | Driver early access form |
| `Host Interest` | Timestamp, Name, Email, Phone, City, Property type, Charger type, Availability, Expected price, Permission status, Consent, Source, Status | Host interest form |
| `Contact Messages` | Timestamp, Name, Email, Phone, Enquiry category, Message, Consent, Source, Status | Contact, general enquiry, partnership and account deletion forms |
| `User Profiles` | Timestamp, Firebase user ID, Name, Email, Phone number, City, Vehicle type, Vehicle model, Connector, Account role, Consent, Account status | The profile form, for signed-in people only |
| `Charging Sessions` | Session ID, Date, Driver reference, Host reference, City, Vehicle type, Connector, Start time, End time, Energy (kWh), Status, Notes | Nothing yet (header row only) |
| `Internal Pricing` | Effective date, City, Charger type, Item, Amount (INR), Unit, Approved by, Status, Notes | Nothing yet (header row only) |

Do not rename or reorder the columns: the script stops instead of writing into the wrong column. Never put internal pricing figures in this public repository.

## Accounts and profiles

Firebase Authentication holds accounts, passwords and sessions. The sheet never receives a password, one-time code or token.

- The website sends a short-lived Firebase ID token with each profile request. The script asks Firebase who it belongs to, and takes the user ID and email from that answer, not from the request.
- Each person has one row, and can save and read only that row. Timestamp is the last save.
- `Account status` starts as `Active`. Change it by hand in the sheet if needed: the website never overwrites it. It is a note for you and does not block sign-in. To block someone, disable the account in the Firebase console.
- Two script properties are required (**Project Settings > Script Properties**): `FIREBASE_PROJECT_ID` and `FIREBASE_WEB_API_KEY`. Both are public identifiers from the Firebase web app. Without them, profiles report "not connected" and the forms keep working.
- If you restrict the Firebase web API key to website addresses, the script can no longer use it. Create a second key limited to the Identity Toolkit API for the script instead.

## Deploy the script

1. Open the private Google Sheet that should own the data.
2. Open **Extensions > Apps Script**, replace the default code with `Code.gs`, and save.
3. Choose the function **setup** and click **Run**. Approve the permission request and **tick every box**: without "Connect to an external service", profiles do not work. Missing tabs are created and existing ones are checked.
4. Click **Deploy > New deployment**, choose type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**.
5. Copy the web app URL. It ends in `/exec`. Opening it in a browser should show `{"ok":true,"service":"NEARVOLT EV website forms"}`.

## Connect the website

1. In the GitHub repository, open **Settings > Secrets and variables > Actions**.
2. On the **Secrets** tab, add a secret named `GOOGLE_SHEETS_WEB_APP_URL` with the `/exec` URL. For a local build, put it in `.env`.
3. Run **Actions > Deploy to GitHub Pages > Run workflow**. The warning on the forms disappears once the URL is valid.
4. Send one test entry through each form, check the tabs, then delete the test rows.

The URL is public because the browser needs it. It is not a credential, and the script never returns sheet data. Never put Google passwords, keys or service-account files in this repository.

## Change the script later

If a change needs a new Google permission, run **setup** in the editor and approve it **before** you publish the new version. Otherwise every form stops until you do.

Use **Deploy > Manage deployments > Edit > New version**, so the URL stays the same.

## Test

- `npm test` runs `Code.gs` against a simulated Google Sheet.
- `npm run verify:forms` fills in every form in a browser and checks the rows. `npm run verify:auth` tests sign-in and profiles with the Firebase Auth emulator. None of them contacts your Google or Firebase accounts.
