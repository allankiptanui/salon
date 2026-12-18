-- Keep the relocatable extension out of the exposed public schema.
alter extension btree_gist set schema extensions;
