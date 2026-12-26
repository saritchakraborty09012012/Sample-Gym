-- D-034: owner-approved launch membership plans (display placeholders until the
-- gym confirms final prices and inclusions - tracked in BLANK_FIELDS.md).
-- The public site shows these three plans as-is; edit them in Admin > Plans
-- (or SQL) once the owner confirms the final terms. Existing slugs are left
-- untouched so re-running never overwrites later owner edits.
insert into public.membership_plans
  (slug, name, description, duration_months, price_inr, joining_fee_inr, features, pt_included, auto_renew, active, terms_status, terms_notes, sort_order)
values
  (
    'ignite-monthly',
    'Ignite',
    'Your all-access pass to the full training floor - no long-term commitment.',
    1,
    1499,
    null,
    '["Full access to strength, cardio, turf & studio","Unisex, air-conditioned gym","Open Mon-Sat, 6:00 AM - 9:30 PM","No lock-in - renew when you are ready"]'::jsonb,
    false,
    false,
    true,
    'VERIFIED',
    'Owner-approved launch plan (D-034) - confirm final price and inclusions before live payments.',
    1
  ),
  (
    'momentum-quarterly',
    'Momentum',
    'Three months to build a routine that actually sticks.',
    3,
    3999,
    null,
    '["Everything in Ignite, for 3 months","Full access to strength, cardio, turf & studio","Unisex, air-conditioned gym","Works out to just ₹1,333/month"]'::jsonb,
    false,
    false,
    true,
    'VERIFIED',
    'Owner-approved launch plan (D-034) - confirm final price and inclusions before live payments.',
    2
  ),
  (
    'elite-annual',
    'Elite',
    'A full year of training at our lowest monthly rate.',
    12,
    11999,
    null,
    '["Everything in Ignite, for 12 months","Full access to strength, cardio, turf & studio","Unisex, air-conditioned gym","Works out to just ₹1,000/month"]'::jsonb,
    false,
    false,
    true,
    'VERIFIED',
    'Owner-approved launch plan (D-034) - confirm final price and inclusions before live payments.',
    3
  )
on conflict (slug) do nothing;
