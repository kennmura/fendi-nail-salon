# Start the Fendi preview

Follow [Fendi preview](FENDI-PREVIEW.md) for the current project. For a new business, use `../website-business-starter/START-HERE.md` or `../outputs/Nail-Salon-Template.zip`.

## Historical setup notes for the original booking starter

Start with a fresh copy of this folder for each business. Customers can book directly on the website you sell. Behind the embedded calendar, each business has its own deployment, admin accounts, database and logo storage.

If you're building the website with ChatGPT Sites, attach this ZIP to the client's project and request: “Use this booking starter for [business name]. Create a fresh booking deployment and storage for this client. Embed its calendar on [website address] and approve [owner's ChatGPT email] as the booking administrator. Keep the deployment private while I test it.” Set the owner's password directly on the deployed admin page.

## 1. Create the client workspace

1. Create a new private ChatGPT Site from this source folder using the Sites template workflow. The new Site receives its own project ID. The template manifest requests a D1 database named `DB` and an R2 bucket named `BUCKET`.
2. Set `BOOKING_ADMIN_EMAILS` on the new Site to the email address the owner uses to sign in to ChatGPT. For multiple administrators, enter a comma-separated list. Leave `BOOKING_DEMO_DATA` unset for a new client. You can use `true` on the first launch of a separate demonstration workspace to add fictional bookings.
3. Deploy the workspace. Sites applies the included SQL migrations. If the owner needs to test on a private deployment you control, grant their account access to that client Site as well. Open `/admin` with an approved account and set its admin password. Each administrator enrolls separately.

Sites provides authenticated visitor identity to the server. A different host requires its own server-verified identity integration and compatible storage bindings. Ordinary website hosting can display a booking link or frame while the booking software runs on Sites.

## 2. Set up the business

| Admin page | What to enter |
| --- | --- |
| **Settings** | Business name, local time zone, currency and logo. Keep the original logo in the client’s brand folder for future edits. Set the time zone before taking bookings. |
| **Team** | Each staff member’s name, role and calendar color. |
| **Services** | Each service’s name, duration, price and eligible staff. Include at least one active service with an active staff member. |
| **Availability** | Weekly hours for each person, followed by date-specific changes and days off. |
| **Calendar** | Review appointments side by side for the selected day or switch to the week. |
| **Appointments** | Review bookings or export the selected date range as a CSV. |

## 3. Connect the existing website

Choose a booking link for a button in the site’s navigation or an inline calendar for a dedicated booking page. Both examples are in `integration/booking.html`. Replace every `https://booking.example.com/book` in the selected snippet with the customer URL of this client’s workspace.

- **Booking button.** Copy the first link into the existing website or set the URL in its button editor. The customer page opens directly.
- **Inline calendar.** On the booking deployment, set `BOOKING_EMBED_ORIGINS` to the exact HTTPS origin of the client’s existing website. For example, `https://www.salon.example`, or both `https://salon.example,https://www.salon.example` if customers use both. Copy the example section into the site’s HTML or embed block. Keep its full-page link visible so customers can book on a small screen or in a browser that blocks the frame. If the existing site restricts frames with a Content Security Policy, allow the booking origin in its `frame-src` policy.

Open `/book` on the destination and try a service, date and staff member using a test name and phone number. Confirm the appointment appears under the correct person in **Calendar**, then cancel it in **Appointments** and check that the time reopens. Enable customer access to the client’s deployment when the business is ready to accept bookings. Check the button or embed on the published client website as a signed-out customer.

## For the developer

With Node.js 22.13 or later and npm installed, run these commands from the extracted project root.

```sh
npm ci
npm run build
node --test tests/*.test.mjs
```

The tests create temporary stores and use synthetic client details. The README covers local development, storage and recovery. To export another clean source copy with Python 3.9 or later, run `python3 scripts/export-template.py ../Website-Booking-Starter.zip`. The ZIP carries the reusable application and migration definitions. Each client’s live bookings, login credentials and uploaded logo remain in that client’s deployment.
