-- A read-only fingerprint of everything the app relies on in the database: one line
-- per column, policy, function, trigger, constraint, index, grant and bucket setting.
-- No row data is read. Run it against two databases and diff the output to see
-- whether they have the same shape:
--
--   psql "$DB_URL" -At -f e2e/schema-fingerprint.sql > local.txt
--
-- Function bodies are compared with whitespace removed, so line endings do not matter.
with lines as (
  select 'column|' || c.table_name || '.' || c.column_name || '|' ||
         c.data_type || ' ' || case when c.is_nullable = 'YES' then 'null' else 'not null' end ||
         ' default ' || coalesce(c.column_default, '-') as line
    from information_schema.columns c
   where c.table_schema = 'public'
  union all
  select 'rls|' || c.relname || '|' || c.relrowsecurity::text
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  union all
  select 'policy|' || p.schemaname || '.' || p.tablename || '.' || p.policyname || '|' ||
         p.permissive || ' ' || p.cmd || ' to ' || array_to_string(p.roles, ',') || ' ' ||
         md5(regexp_replace(coalesce(p.qual, '') || '#' || coalesce(p.with_check, ''), '\s+', '', 'g'))
    from pg_policies p
   where p.schemaname = 'public' or (p.schemaname = 'storage' and p.tablename = 'objects')
  union all
  select 'function|' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')|' ||
         case when p.prosecdef then 'definer' else 'invoker' end ||
         ' anon=' || has_function_privilege('anon', p.oid, 'execute')::text ||
         ' authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')::text ||
         ' config=' || coalesce(array_to_string(p.proconfig, ','), '-') || ' ' ||
         md5(regexp_replace(p.prosrc, '\s+', '', 'g'))
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
  union all
  select 'trigger|' || t.tgrelid::regclass::text || '.' || t.tgname || '|' ||
         md5(regexp_replace(pg_get_triggerdef(t.oid), '\s+', '', 'g'))
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal and c.relnamespace = 'public'::regnamespace
  union all
  select 'constraint|' || k.conrelid::regclass::text || '.' || k.conname || '|' || pg_get_constraintdef(k.oid)
    from pg_constraint k
   where k.connamespace = 'public'::regnamespace
  union all
  select 'index|' || i.indexname || '|' || regexp_replace(i.indexdef, '\s+', ' ', 'g')
    from pg_indexes i
   where i.schemaname = 'public'
  union all
  select 'table-grant|' || g.table_name || '|' || g.grantee || ' ' ||
         string_agg(g.privilege_type, ',' order by g.privilege_type)
    from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated')
   group by g.table_name, g.grantee
  union all
  select 'column-grant|' || g.table_name || '|' || g.grantee || ' ' || g.privilege_type || ' ' ||
         string_agg(g.column_name, ',' order by g.column_name)
    from information_schema.role_column_grants g
   where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated')
     -- Only grants that are narrower than the whole table are interesting.
     and not exists (
       select 1 from information_schema.role_table_grants t
        where t.table_schema = g.table_schema and t.table_name = g.table_name
          and t.grantee = g.grantee and t.privilege_type = g.privilege_type)
   group by g.table_name, g.grantee, g.privilege_type
  union all
  select 'bucket|' || b.id || '|public=' || b.public::text || ' limit=' || coalesce(b.file_size_limit::text, '-') ||
         ' types=' || coalesce(array_to_string(b.allowed_mime_types, ','), '-')
    from storage.buckets b
  union all
  select 'realtime|' || pt.tablename || '|published'
    from pg_publication_tables pt
   where pt.pubname = 'supabase_realtime' and pt.schemaname = 'public'
)
select line from lines order by line;
