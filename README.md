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

## Service desk extension

### Support categories

The ticket form offers 19 IT support categories. The queue groups tickets by category by default and can switch to a flat list or filter to one category. The category report includes total, active and resolved/closed counts.

Apply `0004_ticket_categories.sql` before releasing this version. It adds the support category and maps existing tickets to the closest available category. Existing repair classifications, costs, notes and asset links remain intact. Review older tickets in the general category and reclassify them where appropriate.

The Tickets workspace links support requests to existing assets and employees. It includes a dashboard summary, search and filter pills, age and repeat-issue indicators, ticket details, shift handoff notes, and an asset history drawer. Asset details also show linked tickets.

Repair tickets record the vendor, job reference and costs. After changing a repair ticket to In Progress or Resolved/Closed, the app offers to update the asset lifecycle. Assigned assets must first be returned through the existing custody workflow. Completing a repair creates a maintenance record and an asset audit event. Repair costs must use the asset currency.

The Reports and Tickets pages offer CSV, Excel-compatible downloads and browser printing for the four service desk presets and the filtered queue. Monthly repairs uses the ticket creation month. Reliability review highlights five or more lifetime tickets or repair costs reaching 50% of purchase cost in the same currency.

### Import and refresh

Use Refresh / Sync Now to refresh the local register or import a CSV. The template requires ticket_id, title and requester. Requester and technician can be an existing employee name or email. Asset tags and serial numbers must match existing assets. Other columns are optional, with defaults of General Support, Medium, Open and KES. An existing external ticket ID is updated on import. Review the row results and correct skipped records before importing again.

Last sync records a local refresh or CSV import. The Spiceworks link opens the existing portal. No automatic Spiceworks connection is configured.

### Demo and migration

Migration `0003_tickets.sql` adds the ticket, handoff note and settings tables without rewriting inventory records. Apply pending migrations before deploying this version. The optional `seeds/tickets-demo.sql` adds 14 fictional tickets and four notes only when the ticket table is empty and matching demo inventory exists. Local demo mode runs both seeds. Regenerate them with `npm run seed:generate`. Keep demo data out of production.

### Current limitations

Employee self-service with private, employee-specific views is not implemented. The existing application does not establish verified employee identities. Internal/public note labels are stored for workflow purposes, and the current IT workspace can read all notes. Do not use this build for confidential employee or support data on a publicly accessible site. The My Tickets filter is a saved technician selection for convenience.
