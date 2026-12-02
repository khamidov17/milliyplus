# Migrations

Schema, row-level-security policies and hardening for the platform, applied in
file-name order (the zero-padded `00NN_` files first, then the timestamped
ones).

## Applying

```bash
# Supabase CLI, against a linked development project
supabase db push
# or, against any Postgres that provides the Supabase roles/auth schema
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

Then load the optional sample dataset (original demo questions and one mock
exam):

```bash
psql "$DATABASE_URL" -f supabase/seed/sample_data.sql
```

## Rules

- A new change is a new file. Never edit, rename or delete an applied file:
  the version in the file name is what the Supabase CLI matches against its
  history table.
- Never run DDL from a bare SQL console; it leaves no history row.
- Browser roles (`anon`, `authenticated`) have no write grants on
  answer-bearing tables; reads of `questions` go through the Express API,
  which redacts the answer key (see `src/server/lib/mappers.ts`).

## Notes

- A few later migrations (curriculum units, retirement, imported-question
  staging) were written for a large imported question bank that is not part of
  this repository. They are harmless on a fresh database: their data
  statements match no rows.
- `0003_seed.sql` seeds topics and achievement definitions only. It contains
  no questions.
