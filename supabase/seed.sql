insert into app_private.plans (
  code,
  name_ar,
  name_en,
  description_ar,
  description_en,
  duration_days,
  max_devices,
  max_connections,
  is_active
)
values (
  'demo_30_days',
  'خطة تجريبية لمدة 30 يومًا',
  '30-day demo plan',
  'بيانات تجريبية محلية فقط، وليست للبيع.',
  'Local development data only; not for sale.',
  30,
  2,
  1,
  false
)
on conflict (code) do nothing;
