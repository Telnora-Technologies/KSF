# migrations/ - OLD, NOT USED

These 12 SQL files are **no longer run** (docker-compose does not mount them any more) and are
**not** how the database is built.

The app builds and updates its own tables when it starts (GORM `AutoMigrate`, one call per
module). Production has always worked that way: the Dockerfile never copied this folder and
`deploy.sh` never ran it.

Why they were retired (found in the A22 review):

- On a fresh database they fail at `migration006.sql` (it changes a `shifts.status` column the
  first file never created) and `migration008.sql` (same for `operations.status`).
- They describe an old schema. A local database built from them ends up with leftover required
  columns the code no longer knows (for example `workforces.workforce_branch`, `name`, `age`,
  `phone_number`, `workforce_region_id`), which makes "assign a workforce ID" fail.
- They cannot be re-run safely: running `migration001.sql` on a live database drops and
  recreates about 30 tables.

Kept only as history. If a versioned migration tool is adopted later (tracked as item A22b),
these files should be deleted or replaced by it.

## Starting from a brand-new database

1. Start the app. It builds every table and seeds the 14 roles. Watch the log for
   `Database check: N table-building steps ran, none failed.` If a step fails you will see
   `MIGRATION FAILED (...)` lines and `DATABASE PROBLEM`.
2. A new database has no accounts. Set `FIRST_ADMIN_USERNAME` and `FIRST_ADMIN_PASSWORD` (and
   optionally `FIRST_ADMIN_FIRSTNAME`, `FIRST_ADMIN_LASTNAME`) in the server settings and start
   the app. It creates that Admin only when there is no active Admin, and the person must choose
   a new password at first sign-in. Remove `FIRST_ADMIN_PASSWORD` afterwards.
