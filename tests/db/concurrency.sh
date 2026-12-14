#!/usr/bin/env bash
# Parallel-session tests: overselling, duplicate retries, key conflicts, opposite transfers (deadlocks).
# Called by run.sh with DB set. Uses real concurrent psql sessions against committed fixture data.
set -uo pipefail
: "${DB:?DB must be set}"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
Q() { psql -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
FAILED=0
check() { if [ "$2" = "true" ]; then echo "PASS: $1"; else echo "FAIL: $1"; FAILED=1; fi; }

SALON=00000000-0000-0000-0000-0000000000a1; ACTOR=00000000-0000-0000-0000-0000000000c1
B1=00000000-0000-0000-0000-0000000000b1;    B2=00000000-0000-0000-0000-0000000000b2
L1=00000000-0000-0000-0000-0000000000d1;    L2=00000000-0000-0000-0000-0000000000d2
PA=00000000-0000-0000-0000-0000000000e1;    PB=00000000-0000-0000-0000-0000000000e2
PC=00000000-0000-0000-0000-0000000000e3;    PD=00000000-0000-0000-0000-0000000000e4
Q "insert into salons(id,slug) values ('$SALON','conc');
   insert into profiles(id) values ('$ACTOR');
   insert into salon_memberships(salon_id,user_id,role) values ('$SALON','$ACTOR','admin');
   insert into salon_branches(id,salon_id,name) values ('$B1','$SALON','C1'),('$B2','$SALON','C2');
   insert into inventory_locations(id,salon_id,branch_id,name) values ('$L1','$SALON','$B1','Stock 1'),('$L2','$SALON','$B2','Stock 2');
   insert into inventory_products(id,salon_id,sku,name,unit_of_measure,product_type) values
     ('$PA','$SALON','CA','Oversell','each','retail'),('$PB','$SALON','CB','Retry','each','retail'),
     ('$PC','$SALON','CC','Conflict','each','retail'),('$PD','$SALON','CD','Transfers','each','retail');" >/dev/null
for p in $PA $PB $PC; do
  Q "select public.record_inventory_stock_change_for_salon('$ACTOR','$SALON','$L1','$p','opening',5,10000,null,'open-$p-0001')" >/dev/null; done
Q "select public.record_inventory_stock_change_for_salon('$ACTOR','$SALON','$L1','$PD','opening',10,10000,null,'open-$PD-0001')" >/dev/null
Q "select public.record_inventory_stock_change_for_salon('$ACTOR','$SALON','$L2','$PD','opening',10,10000,null,'open-$PD-0002')" >/dev/null
stock() { Q "select coalesce(quantity_on_hand,0) from inventory_stock_balances where location_id='$1' and product_id='$2'"; }

# A. 12 parallel single-unit sales of 5 units, distinct keys: exactly 5 win, never negative
for i in $(seq 1 12); do
  ( psql -qAt -d "$DB" -c "select public.record_inventory_stock_change_for_salon('$ACTOR','$SALON','$L1','$PA','wastage',-1,null,'parallel sale $i','conc-a-$i-0001')" >"$T/a.$i" 2>&1 ) &
done; wait
WON=$(grep -l movement_id "$T"/a.* 2>/dev/null | wc -l); REJ=$(grep -l insufficient_stock "$T"/a.* 2>/dev/null | wc -l)
check "oversell: exactly 5 of 12 parallel sales succeed (got $WON)" "$([ "$WON" = 5 ] && echo true || echo false)"
check "oversell: the other 7 are rejected as insufficient_stock (got $REJ)" "$([ "$REJ" = 7 ] && echo true || echo false)"
check "oversell: final balance is exactly 0" "$([ "$(stock $L1 $PA)" = "0.000" ] && echo true || echo false)"

# B. 8 parallel retries with the SAME key and params: one movement, one deduction
for i in $(seq 1 8); do
  ( psql -qAt -d "$DB" -c "select public.record_inventory_stock_change_for_salon('$ACTOR','$SALON','$L1','$PB','wastage',-2,null,'double click','conc-b-same-0001')" >"$T/b.$i" 2>&1 ) &
done; wait
OKS=$(grep -l movement_id "$T"/b.* | wc -l); IDS=$(cat "$T"/b.* | grep -o '"movement_id": "[^"]*"' | sort -u | wc -l)
check "retry storm: all 8 requests return a result (got $OKS)" "$([ "$OKS" = 8 ] && echo true || echo false)"
check "retry storm: all 8 return the same movement (got $IDS distinct)" "$([ "$IDS" = 1 ] && echo true || echo false)"
check "retry storm: stock deducted once (5 -> 3)" "$([ "$(stock $L1 $PB)" = "3.000" ] && echo true || echo false)"
check "retry storm: exactly one ledger row for the key" "$([ "$(Q "select count(*) from inventory_movements where idempotency_key='conc-b-same-0001'")" = 1 ] && echo true || echo false)"

# C. same key with DIFFERENT quantities in parallel: one wins, the rest conflict.
# Every variant (1..5) is satisfiable by the 5 units in stock, so the outcome is deterministic. (A variant that fails for
# another reason, e.g. insufficient stock, rolls back and releases the key, so a different variant could then win.)
for i in 1 2 3 4 5; do
  ( psql -qAt -d "$DB" -c "select public.record_inventory_stock_change_for_salon('$ACTOR','$SALON','$L1','$PC','wastage',-$i,null,'racing','conc-c-key-0001')" >"$T/c.$i" 2>&1 ) &
done; wait
WIN=$(grep -l movement_id "$T"/c.* | wc -l); CON=$(grep -l idempotency_conflict "$T"/c.* | wc -l)
check "key conflict: exactly one variant wins (got $WIN)" "$([ "$WIN" = 1 ] && echo true || echo false)"
check "key conflict: the 4 others are rejected (got $CON)" "$([ "$CON" = 4 ] && echo true || echo false)"
check "key conflict: one movement exists for the key" "$([ "$(Q "select count(*) from inventory_movements where idempotency_key='conc-c-key-0001'")" = 1 ] && echo true || echo false)"

# D. 10 transfers each way in parallel: no deadlock, all succeed, totals conserved
for i in $(seq 1 10); do
  ( psql -qAt -d "$DB" -c "select public.transfer_inventory_stock_for_salon('$ACTOR','$SALON','$L1','$L2','$PD',1,'balance out','conc-d-ab-$i-0001')" >"$T/d.ab$i" 2>&1 ) &
  ( psql -qAt -d "$DB" -c "select public.transfer_inventory_stock_for_salon('$ACTOR','$SALON','$L2','$L1','$PD',1,'balance back','conc-d-ba-$i-0001')" >"$T/d.ba$i" 2>&1 ) &
done; wait
DL=$(cat "$T"/d.* | grep -ci deadlock || true); TOK=$(grep -l transfer_id "$T"/d.* | wc -l)
check "transfers: no deadlocks across 20 opposite-direction transfers (got $DL)" "$([ "$DL" = 0 ] && echo true || echo false)"
check "transfers: all 20 succeed (got $TOK)" "$([ "$TOK" = 20 ] && echo true || echo false)"
check "transfers: salon-wide stock conserved at 20" "$([ "$(Q "select sum(quantity_on_hand) from inventory_stock_balances where product_id='$PD'")" = "20.000" ] && echo true || echo false)"
check "transfers: 40 paired movements netting to zero" "$([ "$(Q "select count(*)||':'||sum(quantity_delta) from inventory_movements where product_id='$PD' and movement_type like 'transfer%'")" = "40:0.000" ] && echo true || echo false)"

# E. whole-ledger integrity after the storm
check "integrity: balances equal the ledger (zero drift rows)" "$([ "$(Q "select count(*) from public.inventory_balance_drift('$SALON')")" = 0 ] && echo true || echo false)"
check "integrity: no negative balances" "$([ "$(Q "select count(*) from inventory_stock_balances where quantity_on_hand<0")" = 0 ] && echo true || echo false)"
if [ "$FAILED" = 0 ]; then echo "concurrency tests: all passed"; else echo "concurrency tests: FAILURES"; exit 1; fi
