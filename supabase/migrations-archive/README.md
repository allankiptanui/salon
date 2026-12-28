# Archived migration sources

These files are retained for historical reference and are intentionally outside `supabase/migrations`.

- `legacy-bootstrap/`: numbered bootstrap scripts not represented as versions in the current live Supabase migration ledger.
- `non-ledger-aliases/`: alternate source snapshots whose names overlap applied migrations but whose SQL content does not match the canonical ledger source.

Do not apply these files. The canonical applied migration sources are the timestamped files in `supabase/migrations`, cross-checked against `docs/reconciliation/supabase-migration-ledger.csv`.
