# kinde fieldnote ict asset tracker

A GitHub-ready ICT asset register for Cloudflare Pages Functions and Cloudflare D1. The app includes a dashboard, asset records, current holders, custody history, lifecycle events, and CSV import and export.

## Project layout

- `public/` contains the responsive interface.
- `functions/api/[[path]].js` handles the app's JSON API.
- `migrations/0001_initial.sql` creates the relational tables.
- `scripts/build.mjs` copies the interface into `dist/`.
- `wrangler.example.jsonc` is a local configuration example.

## Run locally

Use Node.js 22 or newer.

1. Run `npm install`.
2. Copy `wrangler.example.jsonc` to `wrangler.jsonc`. Replace the example database ID with the ID of your D1 database.
3. Run `npm run db:local` to create the local tables.
4. Run `npm run dev` and open the address shown in the terminal.

Wrangler stores local development data separately from the hosted D1 database.

## Publish from GitHub

1. Put the contents of this folder at the root of a GitHub repository. Run `npm install` and commit the generated `package-lock.json` with the source.
2. Create a D1 database in Cloudflare. Copy the example Wrangler file as described above and run `npm run db:remote` to apply the schema to that database.
3. In Cloudflare Pages, import the GitHub repository. Set the build command to `npm run build` and the output directory to `dist`. Keep the project root at the repository root.
4. In the Pages project settings, add a D1 binding named `DB` pointing to the database from step 2. Redeploy after adding the binding.
5. Open the Pages URL. The register starts empty.

The local `wrangler.jsonc` is ignored by Git. If you choose to manage Pages settings through a committed Wrangler configuration instead, use the actual project settings and database ID for that environment.

Cloudflare's instructions cover [Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/), [D1 bindings](https://developers.cloudflare.com/d1/best-practices/use-d1-from-pages/), and [migrations](https://developers.cloudflare.com/d1/reference/migrations/).

## CSV import and export

Export CSV downloads the currently filtered asset list. Import CSV accepts the same column headings. Download a blank template from the import dialog.

Required columns are Asset Tag, Category, Model, Location, Tagged Value, and Currency. Optional columns are Make, Serial Number, Purchase Date, Warranty Expiry, Status, Holder, Email, and Department. Dates use `YYYY-MM-DD`. Supported currencies are KES, USD, EUR, and GBP. Categories and statuses must match the choices in the app.

An empty status defaults to In Stock. Assigned rows require Holder, Email, and Department. Imports create new assets and initial lifecycle records. Existing asset tags are skipped and reported. Import does not replace existing records or recreate prior custody history. Each import accepts up to 500 rows.

## Data and access

The database contains assets, employees, assignments, and status events. Values are stored in minor currency units and displayed separately by currency. The hosted AppDeploy database does not automatically transfer to D1.

This version does not include sign-in or verified operator identities. The name “kinde” is part of the requested app name and does not enable Kinde sign-in. Arrange appropriate access control before using real company records on an internet-accessible deployment.

## Deleting an asset

Open an asset in the register and choose **Delete asset**. Confirm the deletion in the dialog. This action is available for newly registered assets still in stock with no assignments or subsequent status changes. Assets with custody or lifecycle history are retained.
