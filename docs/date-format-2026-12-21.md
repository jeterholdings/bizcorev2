# Date presentation — 12/21/2026

Displayed full dates now use `MM/DD/YYYY` across tasks, dashboards, calendars, records, CRM, Finance, HR, Marketing, the team portal, audit history, and activity. Timestamps use `MM/DD/YYYY HH:mm` with the existing Africa/Lagos business timezone. Month-only controls and headings use `MM/YYYY`.

`lib/date-format.ts` owns display formatting and strict date-entry parsing. Date-only values retain their calendar day. Local date/time inputs retain their wall-clock value rather than applying a timezone conversion.

`app/date-input.tsx` displays the requested format independently of the browser locale, retains a calendar-picker button, validates real dates and bounds, supports required/optional fields and form resets, and submits ISO values through forms and controlled change handlers. Numeric entry supports automatic slash insertion. Assignment CSV import accepts US dates and existing ISO dates; displayed record values and workspace CSV exports use US date presentation.

Database dates, API payloads, sorting/filtering keys, calendar comparisons, and standard machine-readable integration formats remain ISO. No migration is required.

Validation: TypeScript, production build, 38 focused regression checks, and desktop/mobile Chrome verification under an `en-GB` browser locale. Browser checks cover inline edits, task-form submission, persisted ISO values, and mobile overflow. Tests are available through `npm run test:dates` alongside the existing workspace regression suites.
