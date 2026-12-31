# Phone sign-in: setup guide

The code is ready but switched off. The website shows "Phone sign-in will be available soon." until every step below is done.

**Nothing here may be done without the owner's explicit approval.** Steps 1 to 4 change the live Firebase project. Step 4 can cost money.

| Setting | Where | Now |
| --- | --- | --- |
| `VITE_ENABLE_PHONE_AUTH` | GitHub: Settings → Secrets and variables → Actions → Variables | Not set, which means off |
| Phone provider | Firebase console | Do not enable yet |
| Billing | Firebase console | Do not link yet |

## Before you start

- Publish an updated Privacy Policy. Today it says that phone and SMS sign-in are not available. Google also receives and keeps the phone numbers, and [asks you to have people's consent](https://firebase.google.com/docs/auth/web/phone-auth).
- Decide about profiles. An account with only a phone number can open the dashboard but cannot save a profile, because `google-apps-script/Code.gs` accepts only a confirmed email address.
- Someone who uses email today and a phone number tomorrow gets two separate accounts.

## 1. Enable Phone sign-in in Firebase

1. Open the [Firebase console](https://console.firebase.google.com/) and choose the NEARVOLT EV project.
2. Go to **Authentication → Sign-in method**.
3. Choose **Phone**, turn it on and save.
4. In the same place, under **Phone numbers for testing**, add a fictional number with a 6-digit code of your choice. Firebase sends no SMS to these numbers. Never write them in this repository, and remove them when testing ends.

## 2. Add the production website to Authorized Domains

1. Go to **Authentication → Settings → Authorized domains**.
2. Add the website's domain only, without `https://` or a path. For this site that is `nearvoltev.com`, and also `www.nearvoltev.com` if people can open the site there.
3. `localhost` does not work for phone sign-in.

## 3. Configure the SMS region policy for India

1. Go to **Authentication → Settings → SMS region policy**.
2. Choose **Allow** and select only **India (IN)**. New projects allow no region, so no SMS is sent until this is set.
3. Keep other countries off. This limits abuse and unexpected cost. People with another country code then see a message that asks them to use Google or email.

## 4. Link billing only after explicit approval

1. Do step 5 first.
2. Get the owner's written approval for production activation.
3. Only then link a billing account. [Firebase's price list](https://firebase.google.com/pricing) shows phone sign-in as not applicable on the no-cost Spark plan and billed per SMS on the Blaze plan.
4. Set a budget alert in Google Cloud on the same day. An alert sends an email; it does not stop the spending.

## 5. Check the current official price before activation

Prices and free allowances change, so this guide gives no figures. On the day you decide, read:

- [Firebase pricing](https://firebase.google.com/pricing)
- [Identity Platform pricing](https://cloud.google.com/identity-platform/pricing), which lists the SMS price by country
- [Firebase Authentication limits](https://firebase.google.com/docs/auth/limits)

Write down the India price, the date you read it and the monthly amount you accept. Do not rely on blogs or older notes.

## 6. Turn it on

1. Steps 1 to 5 are done and approved.
2. On GitHub, add the variable `VITE_ENABLE_PHONE_AUTH` with the value `true`. Any other value means off.
3. Publish the site again.
4. On the live site, sign in with the fictional number from step 1. Pass the reCAPTCHA, enter the code, check the dashboard, refresh, then sign out.
5. Check that Google and email sign-in still work.

**To turn it off again:** delete the variable or set it to `false`, then publish. To stop SMS at once, disable the Phone provider in Firebase.

## Safety rules in the code

- reCAPTCHA is always shown, and there is no setting that turns it off. A unit test checks this.
- No real phone number or code is stored in this repository. The website does not save numbers or codes, and does not send them to Google Sheets.
- The automated tests (`npm run verify:auth`) use a fictional number with Firebase's local emulator, which sends no SMS.
