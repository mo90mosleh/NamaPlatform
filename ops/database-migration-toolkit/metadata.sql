WITH RECURSIVE vault_objects(classid,objid,objsubid) AS (
 SELECT d.classid,d.objid,d.objsubid FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid
 WHERE d.refclassid='pg_extension'::regclass AND e.extname='supabase_vault'
 UNION
 SELECT d.classid,d.objid,d.objsubid FROM pg_depend d JOIN vault_objects v
 ON d.refclassid=v.classid AND d.refobjid=v.objid
),
functions AS (
 SELECT n.nspname schema,p.proname name,pg_get_function_identity_arguments(p.oid) arguments,
 pg_get_functiondef(p.oid) definition,p.prosecdef security_definer,p.proconfig settings,
 pg_get_userbyid(p.proowner) owner,p.proacl::text acl
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND p.prokind IN ('f','p')
),
views AS (
 SELECT n.nspname schema,c.relname name,pg_get_viewdef(c.oid,true) definition
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('v','m') AND n.nspname NOT IN ('pg_catalog','information_schema')
)
SELECT json_build_object(
 'extensions',(SELECT coalesce(json_agg(json_build_object('name',extname,'version',extversion,'schema',n.nspname)),'[]')
 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace),
 'extension_tables',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,
 'extension',e.extname,'dump_registered',c.oid=ANY(coalesce(e.extconfig,ARRAY[]::oid[])))),'[]')
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_depend d ON d.classid='pg_class'::regclass AND d.objid=c.oid
 JOIN pg_extension e ON d.refclassid='pg_extension'::regclass AND d.refobjid=e.oid
 WHERE d.deptype='e' AND c.relkind='r'),
 'schemas',(SELECT coalesce(json_agg(json_build_object('name',nspname,'owner',pg_get_userbyid(nspowner),'acl',nspacl::text)),'[]')
 FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema'),
 'functions',(SELECT coalesce(json_agg(functions),'[]') FROM functions),
 'views',(SELECT coalesce(json_agg(views),'[]') FROM views),
 'policies',(SELECT coalesce(json_agg(p),'[]') FROM pg_policies p),
 'table_security',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,
 'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'owner',pg_get_userbyid(c.relowner),'acl',c.relacl::text)),'[]')
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT LIKE 'pg_%'),
 'vault_external_dependents',(SELECT coalesce(json_agg(pg_describe_object(v.classid,v.objid,v.objsubid)),'[]')
 FROM vault_objects v WHERE NOT EXISTS(SELECT FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid
 WHERE d.classid=v.classid AND d.objid=v.objid AND d.deptype='e' AND e.extname='supabase_vault')
 AND pg_describe_object(v.classid,v.objid,v.objsubid) NOT LIKE '%vault.%'),
 'vault_text_references',(SELECT coalesce(json_agg(x),'[]') FROM (
 SELECT schema,name FROM functions WHERE schema<>'vault' AND definition ~* '\mvault\s*\.'
 UNION SELECT schema,name FROM views WHERE schema<>'vault' AND definition ~* '\mvault\s*\.'
 ) x),
 'foreign_keys',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',con.conname,
 'definition',pg_get_constraintdef(con.oid),'validated',con.convalidated)),'[]') FROM pg_constraint con
 JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE con.contype='f'),
 'roles',(SELECT coalesce(json_agg(json_build_object('name',rolname,'login',rolcanlogin,'superuser',rolsuper,'bypass_rls',rolbypassrls)),'[]') FROM pg_roles WHERE rolname NOT LIKE 'pg_%')
);
