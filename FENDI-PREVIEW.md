# Fendi Nail Salon | Local preview

This is the original Fendi client project with the full nail salon template and an updated one-page homepage. The previous frontend offer is unchanged. Showing the booking preview does not record agreement to buy the separate booking option. Keep the site private. No customer appointment, payment, email or text is created by the homepage.

## Preview on this computer

The running site is [Fendi](http://127.0.0.1:5173/). If it needs restarting, open PowerShell in this folder and run `npm run dev`. The development server uses local emulated D1 and R2. It has its own ignored `.dev.vars` and `.wrangler/state` directories or files. Do not distribute them.

For a fresh local checkout use Node.js 22.13 or newer. Run `npm ci`, then create a local `.dev.vars` file with the following preview-only values before the first visit.

```dotenv
BOOKING_DEMO_DATA=true
BOOKING_FENDI_PREVIEW=true
BOOKING_ADMIN_EMAILS=seedy@sites.test
```

Run `npm run preview:db` to apply the four local schema migrations. It can be repeated without clearing records. Run `npm run dev`. Use the loopback address above. Keep the existing project identifier and bindings separate from every other client. The updated fourth migration adds cancellation tokens to the appointment table without replacing existing appointments.

## What to review

- [Homepage](http://127.0.0.1:5173/) opens the template’s booking page from every “Book a time” button. Selecting a service or artist carries that choice into booking. “Try this look” selects the nail art service and adds the featured design to the editable appointment notes.
- [Test booking](http://127.0.0.1:5173/book) supports multiple services, artist availability, appointment details and cancellation. Only enter synthetic details. Saving creates a local test record. The browser can remember private management links and display previous test appointments on the homepage. The server refuses appointment creation with demo mode disabled.
- [Artist directory](http://127.0.0.1:5173/team) and [gallery](http://127.0.0.1:5173/gallery) show the template’s artist pages, work galleries and availability. The profile calendar links into the test booking flow.
- [Admin](http://127.0.0.1:5173/admin) uses the template’s local sign-in and password setup. The sign-in button uses a simulated identity on the local development server. Set a unique local password of at least 15 characters on first use. No password is bundled. The live allowlist and remote store were untouched.
- Admin changes to active services, prices, team assignments and photos appear after refreshing. Existing stores keep their records. A new demo store starts with the nine sample services and three sample artists. The homepage only reads public catalog fields and shows sample shifts until both artist and schedule verification are enabled. The booking calendar uses admin-maintained shifts and day overrides.

## Content and approval

Edit [site.ts](src/config/site.ts) for the contact details, navigation, homepage sections, media paths, timed captions, verification switches and initial sample catalog. Sample seeds apply only to a new test store. Use the admin workspace to edit existing records. Keep the preview notices until the salon confirms services, prices, durations, artist details, assignments, weekly schedules, special closures, photos and hours. No open/closed status appears until hours are verified. Check the owner’s access and contact details before any separate launch review.

The imagery in [public/media](public/media) is generated inspiration, including both responsive hero stills. It does not document staff, clients or finished work by Fendi. Local fonts and the accompanying licenses are in [public/fonts](public/fonts). See [image prompts](research/homepage-images.md).

## Locally rendered opening film

The homepage uses a silent 10-second walk from an imagined salon entrance to the cobalt manicure. Scroll to move the camera, or use the circular arrow to skip to services. The video is a local composite using generated scenery, hand and tool textures with animated doors, a camera move, focus transitions and a brush stroke. It does not show the actual salon or staff.

The [landscape master](film/work/fendi-landscape.mp4) is 3840 × 2160. The [portrait master](film/work/fendi-portrait.mp4) is 2160 × 3840. Both are 24 fps. The public files are 1920 × 1080 and 1080 × 1920, with one H.264 keyframe per frame and separate JPEG posters.

The [renderer](film/render.ps1) and [source images](film/source) are separate from the web assets. On Windows use the commands below from the project directory to regenerate the films. Running the renderer replaces the local masters when `-Replace` is supplied. To use different masters skip the render command and pass their folder to `prepare:film`. The [original brief](hero-film-prompt.txt) includes the required filenames.

```powershell
$env:FFMPEG = (Resolve-Path '..\.work\north-media\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe').Path
.\film\render.ps1 -Replace
npm run prepare:film -- film/work --replace
npm run prepare:film -- --verify
```

Both outputs must pass validation before installation. Restart the development server or rebuild after adding files. Vite detects each MP4 and JPEG pair in `public/media`. Missing files, load errors, data saver and reduced motion use a single-screen still. The hero photo managed in Admin supplies this fallback. Before a public launch confirm the imagery with the owner and check playback on physical iPhones and Android phones.

## Verification

Run `npm run typecheck`, `npm run lint`, `npm run build`, then `npm test`. The integration suite uses disposable local Workers and must run against the latest build. The booking tests cover scheduling boundaries, missing authorization, overlapping times, idempotency, cancellation, managed photos, and preservation of earlier single-service bookings.
