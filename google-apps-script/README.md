# Connect the website forms to Google Sheets

The website has no backend for forms. Each form posts to one Google Apps Script web app, which adds a row to a private Google Sheet.

| Website form | Sheet tab |
| --- | --- |
| Driver early access | `Customer Leads` |
| Host interest | `Host Interest` |
| Contact, general enquiry, partnership and account-deletion requests | `Contact Messages` |

Columns in every tab: Timestamp, Name, Email, Phone, City, Vehicle type/model, Connector, Message, Consent, Status.
Form answers without their own column (property type, organisation, enquiry category and so on) are written inside Message.

## Deploy the script

1. Create a Google Sheet in the Google account that should own the data. In **File > Settings**, set the time zone to India. Keep the sheet private.
2. Open **Extensions > Apps Script**, replace the default code with `Code.gs`, and save.
3. Choose the function **setup** and click **Run**. Approve the permission request. The three tabs appear in the sheet.
4. Click **Deploy > New deployment**, choose type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**.
5. Copy the web app URL. It ends in `/exec`. Opening it in a browser should show `{"ok":true,"service":"NEARVOLT EV website forms"}`.

## Connect the website

1. In the GitHub repository, open **Settings > Secrets and variables > Actions > Variables**.
2. Add a variable named `GOOGLE_SHEETS_WEB_APP_URL` with the `/exec` URL. For a local build, put it in `.env`.
3. Build again. The warning on the forms disappears once the URL is valid.
4. Send one test entry through each form, check the matching tab, then delete the test rows.

The URL is public because the browser needs it. It is not a credential, and the script never returns sheet data. Never put Google passwords, keys or service-account files in this repository.

## Change the script later

Use **Deploy > Manage deployments > Edit > New version**, so the URL stays the same.

## Test

`npm test` runs `Code.gs` against a simulated Google Sheet. It does not contact Google.
