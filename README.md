# Kinde Fieldnote ICT Asset Tracker

A lightweight Cloudflare Pages and D1 inventory workspace for a small IT team. The existing green sidebar, dashboard and register layout are retained. The same data layer also runs locally with Node and SQLite.

## Gap analysis

| Existing | Upgrade |
| --- | --- |
| Dashboard, value totals and status breakdown | Category and status charts, repair counts and 30/60/90-day expiry alerts |
| Asset register and CSV import/export | UUIDs, generated reusable tags, procurement, lifespan and hardware/license details, additional filters |
| Employee assignments and status events | Employee directory, transfers, returns, handover acknowledgment and immutable audit timeline |
| Basic asset details | Four tabs for specifications, custody/audit, maintenance and documents |
| No maintenance, documents or report views | Repair records, PDF/image previews and printable CSV/PDF reports |

## Local preview

Use Node 22.13 or newer. From the project directory:

    npm run demo

Open http://127.0.0.1:8788. The local database is stored in `.data/fieldnote.sqlite`. Demo mode seeds 18 fictional assets and 6 fictional employees only when both tables are empty. Use `npm start` for an empty workspace. Run `npm run check` for the in-memory migration and workflow checks.

The generated demo SQL is in `seeds/demo.sql`. Regenerate it with `npm run seed:generate`. Never apply the demo seed to a production database containing company records.

## Data and migration

`0001_initial.sql` is the original schema. `0002_inventory.sql` copies the legacy records into UUID-based assets and employees, retains custody and status history, and adds audit, maintenance and attachment tables. Numeric legacy asset URLs remain resolvable through `legacy_id`. Old categories and statuses are mapped to the new lists. Disposed assets become Retired. The original status text remains in the imported audit events.

The asset tag is unique among non-retired records and may be reused after retirement. Serial numbers are unique when populated. Before upgrading, check for duplicate nonempty serial numbers in the original assets table. Resolve duplicates deliberately before migrating. The migration will fail if they violate the new unique index.

Asset insert and update triggers append audit records. Audit rows cannot be updated or deleted through the application or ordinary SQL updates. Deleting an unused asset removes it from the register while retaining its audit record. Assets with custody, maintenance or subsequent status history must be retired.

## Cloudflare release

1. Back up the existing D1 database and rehearse the migration on a separate copy. Record the original asset, assignment and status-event counts. Check duplicate serials with `SELECT serial_number, COUNT(*) FROM assets WHERE trim(serial_number) <> '' GROUP BY serial_number COLLATE NOCASE HAVING COUNT(*) > 1;` before migration.
2. Install dependencies with `npm install`. Use a local Wrangler configuration based on `wrangler.example.jsonc` with the existing D1 database name, ID and binding `DB`. Do not commit local configuration.
3. Review pending migrations with `npx wrangler d1 migrations list <DATABASE_NAME> --remote`. Apply to the rehearsal database first with `npx wrangler d1 migrations apply <DATABASE_NAME> --remote`.
4. Verify migrated counts, active holders, audit history and sample workflows in the rehearsal environment. The old application cannot use the new schema, so schedule the production migration and code release together during a maintenance window.
5. Apply the migration to the intended production database, then deploy the updated Pages build. Pages uses `npm run build` with output `dist` and the existing `DB` binding. Confirm the site and records after deployment.

If the migration or verification fails, stop the release and use the rehearsed database recovery procedure. Restoring only the old application after a successful schema migration is insufficient.

Cloudflare references: [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) and [D1 import/export](https://developers.cloudflare.com/d1/best-practices/import-export-data/).

## Workflows

- Open an asset to view its four tabs. Assign to an active employee, transfer custody, or record a return with condition notes and a destination status.
- The handover form opens after assignment. Print or save it as PDF, download the HTML form, and record the employee acknowledgment.
- Log maintenance from the asset or maintenance view. Complete a repair with its return date. Return an assigned asset before logging a repair.
- Upload receipts, warranties, handover forms and disposal certificates. The initial implementation stores PDF, PNG and JPEG files in D1 with a 700 KB per-file limit. Larger files need a separate document storage integration.
- Reports include inventory summaries, employee accountability, upcoming expirations, filtered inventory and maintenance costs. Use CSV export or the browser print dialog to save a PDF.
- Import uses the downloadable CSV template and accepts columns from the earlier export. The wizard validates rows and reports duplicates or errors. Assigned rows require an employee name, email and department. Rows without a status start In Stock.

## Application routes

The Pages Functions API is under `/api`. Assets and employees support listing and creation, with updates on individual records. Asset detail includes audit, assignments, maintenance and documents. Workflow routes include `/api/assets/:id/assignments`, `transfer`, `return`, `status`, `acknowledge`, `maintenance` and `documents`. Audit entries have no edit or delete endpoints.

The tracker does not include a sign-in system. Use fictional records for demonstrations.
