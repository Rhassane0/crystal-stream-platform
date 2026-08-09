select table_schema, table_name
from information_schema.tables
where table_schema in ('public', 'app_private')
order by table_schema, table_name;
