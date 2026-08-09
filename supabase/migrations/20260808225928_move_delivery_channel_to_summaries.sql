alter table public.summaries
  add column delivery_channel text not null default 'sms',
  add constraint summaries_delivery_channel_check
    check (delivery_channel in ('sms', 'email', 'both'));

update public.summaries as summary
set delivery_channel = organization.default_communication_channel
from public.organizations as organization
where organization.id = summary.organization_id;

alter table public.organizations
  drop column default_communication_channel;
