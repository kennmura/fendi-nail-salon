# Fendi Nail Salon

See [Fendi preview](FENDI-PREVIEW.md) for the current local site, nail salon template, booking safeguards, film workflow and checks. Keep this project private. The homepage opens the template’s booking flow at `/book` in test mode.

## Earlier booking integration notes

The notes below are historical. Use `../website-business-starter/START-HERE.md` for a new client.

Add booking to an existing business website using the client's own name, logo, services and team. Customers book at `/book`, either inside the existing website or from its booking button. The administrator manages appointments at `/admin`. For a new installation, open [START-HERE.md](START-HERE.md).

## Launch a client workspace

1. Use the reusable source package to create a new Site for each business and retain its assigned Site identity for future updates. Each installation has its own Cloudflare D1 database bound as `DB` and R2 bucket bound as `BUCKET`. The versioned SQL migrations in `drizzle/` create the schema. Customer data and logos are stored outside the application source.
2. Set `BOOKING_ADMIN_EMAILS` in the destination’s runtime environment to the comma-separated ChatGPT sign-in email addresses of the intended administrators. Set it as a secret. Each administrator signs in to their approved ChatGPT account at `/admin` and sets a personal workspace password on the first visit. Only an approved account can set a password. Later visits require that account and an active password session. The server checks both before showing the calendar or allowing management actions.
3. For a new client, leave `BOOKING_DEMO_DATA` unset. Setting it to `true` on first use populates a demonstration business with fictional staff, services and appointments. Changing it later leaves existing records intact.
4. Deploy privately for setup. Open **Settings** and enter the business name, currency and time zone. Under **Business logo**, select **Choose logo**, preview the PNG or JPEG and select **Save logo**. The booking page and admin workspace use this logo. Removing it restores the business name. Add the team under **Team**, assign services and prices under **Services**, and set weekly hours and date exceptions.
5. Open **Booking page** and check a service, a day and a staff member. Verify that multiple eligible staff can be selected, a confirmed booking appears in Calendar, and cancellation releases its time slot. Use sample client details during setup.
6. Once the business is ready for live bookings and the owner authorizes launch, enable customer access on the destination and link the client website’s booking buttons to its `/book` URL. The admin allowlist and password gate continue to apply when the customer page is public. On a shared device, use the lock control before leaving.

## Scheduling rules

Appointments use the business time zone. Staff have a single working interval per weekday and may replace those hours or take a day off on a specific date. Available starts fall on 15-minute boundaries, take service duration into account and must fit entirely within working hours. Two staff can serve clients at the same time. The database enforces conflicts within each staff calendar when the reservation is saved. Customers enter their name and phone number to reserve a time. Email and appointment notes are optional. The same contact rules apply when an administrator books on a customer’s behalf. Existing appointments keep their saved contact information. Customers get an on-screen confirmation.

Staff and services can be deactivated. This removes them from new customer bookings and preserves appointment history. Clients, contact details, notes and appointment status are available to authorized administrators.

Customers can hold three upcoming confirmed appointments per phone number by default. The owner can change this to a value from 1 to 20 in **Settings**. Staff can book additional appointments for a customer. Cancelling an appointment frees capacity immediately. The phone number is a contact detail and does not establish the customer's identity.

The booking endpoint also accepts up to ten public booking attempts per trusted network address in each ten-minute window. The limiter uses a keyed digest that changes each window. When the hosting service cannot supply a reliable visitor address, only the per-phone limit applies. Customers can still view services, compare staff and browse open times.

## Connect an existing website

For an inline calendar, set `BOOKING_EMBED_ORIGINS` on the client's booking deployment to the approved HTTPS website origin, such as `https://www.salon.example`. List each permitted origin separately, using commas. Embed the calendar on the existing site's booking page and include a direct **Book an appointment** link for visitors who want to open it in a new page. Replace the example URL with the client's actual booking address.

```html
<iframe src="https://booking.salon.example/book" title="Book an appointment"
        loading="lazy" width="100%" height="800"></iframe>
```

The admin page always blocks framing. The booking page permits same-origin framing by default. A private deployment still requires platform access.

When hosting the application outside ChatGPT Sites, replace the Sites identity adapter with a server-verified identity provider before enabling admin access. On Sites the gateway supplies the administrator identity. On another host, incoming identity headers alone cannot authenticate a user. Linking or embedding a Sites-hosted booking page keeps authentication on Sites.

## Where client data lives

| Data | Storage | Access |
| --- | --- | --- |
| Appointments | The client's D1 `appointments` table holds date, staff, service, start/end, status, booked price and currency, name, required phone, optional email and notes. | Authorized admins can review and export records. The person submitting a booking receives their confirmation. |
| Staff, availability, prices and business settings | The client's D1 `staff`, `services` and `workspace` tables | The customer sees the public service list, eligible staff, prices and open times. Admins edit the full records. |
| Workspace passwords and sessions | The client's D1 admin tables hold salted password hashes and expiring session-token digests. | Server-side authentication. The admin allowlist is a deployment secret. |
| Business logo | One PNG or JPEG in the client's R2 bucket | The booking page can read the logo. Only an unlocked admin can upload, replace or remove it. |

Redeploying the same Site with the same bindings preserves its records and logo. Start the next client with a new Site, fresh storage and their own admin allowlist. Keep the same deployment when redesigning a client's front-end website. Update the approved embedding origin if the website domain changes.

**Business handoff.** From **Admin → Appointments → Export appointments**, choose a date range and select **Download CSV**. The file includes contact details and appointment notes for that range. It is independent of the filters in the appointment list. Deliver it only to the business's authorized recipient. The reusable ZIP contains the application and schema, with no live appointments, credentials or uploaded logos.

**Recovery.** The hosting operator should record the client, deployment, database, bucket, authorized admin and support contact at handoff. Confirm access to the hosting provider's restore process and its retention window on the client's plan. D1's point-in-time recovery is managed by the hosting provider. The appointment CSV covers business records for the selected range. A full recovery also requires the database, and the owner should retain the original logo separately. [Cloudflare D1 backup and recovery](https://developers.cloudflare.com/d1/reference/time-travel/)

## Local development

Use Node.js 22.13 or later. Install the locked dependencies, then run `npm run build`. The build writes `dist/server/wrangler.json` for the local D1 binding. Apply each pending SQL migration, in order, using the migration filename from `drizzle/`.

For a fresh local database, run the migrations in order.

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_daily_stick.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_admin_password_sessions.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_public_booking_limits.sql
npm run dev
```

Development uses a local database and bucket. To seed a disposable demo, explicitly enable `BOOKING_DEMO_DATA` before its first use. Production builds require both the approved account and a password session for administrative actions. Run `npx tsc --noEmit`, `npm run build` and `node --test tests/*.test.mjs` after changes. The shared API types are in `lib/booking-types.ts`. Add schema changes to `db/schema.ts`, run `npm run db:generate`, and retain each generated migration.
