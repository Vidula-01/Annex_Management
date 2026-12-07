# Annex Management System · React + Vite

## Windows setup

Extract the ZIP and open the **Annex-React** folder in VS Code. Run the commands below from this folder in PowerShell. Use Node.js 22.13+ or 24 LTS and MySQL 8 or MariaDB 10.5+ (XAMPP works).

1. Start MySQL. If you already have the original annexmanagement database, keep it and skip the import. For a fresh database, use phpMyAdmin → Import → choose **database/schema.sql** → Import.
2. Install both projects.

   ```powershell
   npm install
   ```

3. For an existing installation, copy your old project’s private **.env** into **Annex-React** next to this README. Keep PORT=3000 for the default Vite proxy. For a new installation, run these commands.

   ```powershell
   Copy-Item .env.example .env
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   Paste the generated value after JWT_SECRET= in .env and fill in DB_USER and DB_PASSWORD for your MySQL installation. Keep this file private. Use a dedicated database user for deployment. SMTP credentials and EMAIL_FROM are needed for email recovery.

4. Only for a new database without an admin, run `npm run seed:admin`. Enter your username, email and password at the prompts. Existing accounts continue to use the original database.
5. Run `npm start`. This builds the React frontend and starts Express. Open **http://localhost:3000** or **http://localhost:3000/login**.

## Editing the project

For hot reload, stop the previous server with Ctrl+C. Open two terminals in Annex-React. In the first run `npm run api`. In the second run `npm run dev`. Open the Vite URL, normally http://localhost:5173. The Vite proxy forwards /api to Express on port 3000. If you change PORT, update both proxy targets in my-react-app/vite.config.js.

| File or folder | Purpose |
| --- | --- |
| my-react-app/src/App.jsx | React Router routes for all 15 pages |
| PublicSite.jsx and Account.jsx in src | Public site, login, OTP recovery and password change |
| Dashboard.jsx, Rooms.jsx, Residents.jsx and Operations.jsx in src | Admin pages and charts |
| Profile.jsx and Services.jsx in src | Resident area |
| Portal.jsx, Shared.jsx, api.js and Theme.jsx in src | Navigation, session checks, requests and styling |
| backend | Express API and role checks. bcrypt 6 provides native builds for current Node versions |
| database | MySQL schema and first admin script |

Put local gallery files in my-react-app/public/assets/images and enter paths such as /assets/images/room-1.jpg in Website Settings. Rebuild after adding files when using Express. The redesign bundles sample Unsplash interiors and local font packages. No real property photos were supplied.

## Checks

- `npm run build` creates my-react-app/dist. Express serves the compiled app and handles direct route requests.
- `npm run lint` checks React source.
- `npm test` runs the original backend integration suite. Use a separate local test database server. The tests drop and recreate annexmanagement_test and require database creation privileges. Do not run against a live database.

Use HTTPS and secure secrets for production. Keep .env, node_modules and generated dist files out of version control.

## React structure

Vite uses one index.html shell with an empty root. React creates the entire interface. JSX compiles to JavaScript. Theme.jsx uses Emotion style objects for the original layout, responsive rules and animations. The browser applies the generated CSS. React Router handles navigation, including /rooms, /login, /admin/dashboard and /resident/dashboard. Replace old bookmarks that end in .html with the extensionless URLs.

The root package.json uses npm workspaces. Run npm install from Annex-React to install Vite, React and Express together. No global Vite installation is required.

## Customizing the redesign

- Use your existing database and existing .env. This update needs no new tables. Never overwrite the old folder or run a test reset on the real database.
- The initial banner uses my-react-app/public/photos/6.jpg. The next slides use 5.jpg and 3.jpg. Replace these with your own landscape photos using the same names. The included sample image source URLs are in my-react-app/public/sources.txt. Replace sample imagery before representing the property to prospective residents.
- For individual rooms, place a photo named after the room number in my-react-app/src/roomPhotos, for example 101.jpg or A12.webp. The build also accepts .png or .jpeg. Without a matching file, cards show a clearly marked sample image. Restart npm start after adding photos.
- Set your annex name, contact details, facilities, gallery paths and logo in Website settings. Only photos placed at public paths are suitable for display. Do not include identity documents or resident records.
- Room search shows available beds only. Single and double mean room capacities of one and two. Shared means three or more. Search 101 for that exact number or combine it with amenities, for example 101 Wi-Fi. Search results can be bookmarked.
- Admin → Rooms & beds → choose a free bed → select a resident → Check in. Check-in & out includes recent active allocations and stay history (up to 200 per list). Use # followed by a numeric resident ID for exact resident lookup.
- Reports → choose a report → Print / Save PDF. Rent invoices can be generated automatically (see Monthly rent invoices below). This version does not process online payments.
- In mobile view, open the menu beside the workspace name. Motion follows the device's reduced-motion preference.

## Monthly rent invoices

Built on the existing payments table. No schema change, so existing databases keep working as they are.

- Admin → Payments → **Generate rent invoices** (leave the month blank for this month) creates one pending `Rent YYYY-MM` payment for every active resident. It is safe to run again. A resident is skipped when they already have that month's invoice (any status, so a cancelled invoice stays cancelled) or already have a paid payment of at least their monthly rent recorded in that month, which stops people who were recorded by hand from being billed twice. The first month is billed in full. A room change mid-month does not create a second invoice.
- Each unpaid row has **Mark paid** with the payment method. It sets the status to paid and the date received.
- The payment date of an invoice is its due date: `RENT_DUE_DAY` (default 1), or the move-in date for someone who moved in after that day. Pending invoices more than `RENT_GRACE_DAYS` (default 5) past due become overdue.
- Automatic daily run and email reminders are **off by default**. Set `RENT_AUTOMATION=true` in .env to turn them on, so upgrading never starts billing or emailing by surprise. The job runs once a day after `RENT_RUN_HOUR` (default 8, server time). It creates invoices, flags overdue ones and emails residents 3 days before the due date (`RENT_REMINDER_DAYS_BEFORE`, 0 disables this), on the due date, and 3, 7 and 14 days after. Reminders need the SMTP settings; without them they are skipped. Sent reminders are remembered in memory, not in the database, so a restart on the same day can send one again.

## Public site extras

- The home banner shows how many beds are free and the lowest rent, from `/api/public/rooms`.
- Call and WhatsApp buttons use the phone number in Website settings. WhatsApp appears only when the number is in international format (starting with + and the country code, or 00). Call always appears.
- The contact form has a hidden honeypot field and allows 5 messages per hour per visitor address. Behind a reverse proxy set `TRUST_PROXY=1` (the number of proxies), otherwise every visitor looks like the proxy. This also applies to the login and password recovery limits.
- Replacing the sample photos with real ones is still manual: see Customizing the redesign.

## Verification on your own installation

Use a test database with a test admin and resident. Verify registration, first-login password change, allocation, an attempted duplicate allocation, a payment, a complaint and reply, a published notice, and check-out. Confirm that check-out restores availability. Check that each resident sees only their own records. Test OTP delivery using your own SMTP configuration. The packaged interface contains no sample accounts or simulated API server.
