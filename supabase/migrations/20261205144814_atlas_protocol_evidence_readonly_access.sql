revoke insert, update, delete, truncate, references, trigger
on public.atlas_protocol_registry, public.atlas_protocol_observations
from anon, authenticated;

grant select on public.atlas_protocol_registry, public.atlas_protocol_observations
to anon, authenticated;

grant all on public.atlas_protocol_registry, public.atlas_protocol_observations
to service_role;
