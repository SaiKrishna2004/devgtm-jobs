-- 0019: profile country is a canonical country name (FIX_QUEUE 36b).
-- The /welcome and /account forms now offer the same country list the feed filter uses (lib/countries.ts), so profile data is clean.
-- Existing free-text values are kept only when they match a name on that list (ignoring case and spaces), stored in the canonical spelling;
-- everything else becomes NULL. The list is repeated here on purpose (the database enforces it); lib/countries.test.ts fails if the two drift.

with canon(name) as (values
    ('Argentina'),
    ('Australia'),
    ('Austria'),
    ('Belgium'),
    ('Brazil'),
    ('Canada'),
    ('Chile'),
    ('China'),
    ('Colombia'),
    ('Denmark'),
    ('Finland'),
    ('France'),
    ('Germany'),
    ('Hong Kong'),
    ('India'),
    ('Indonesia'),
    ('Ireland'),
    ('Israel'),
    ('Italy'),
    ('Japan'),
    ('Kenya'),
    ('Malaysia'),
    ('Mexico'),
    ('Netherlands'),
    ('New Zealand'),
    ('Nigeria'),
    ('Norway'),
    ('Philippines'),
    ('Poland'),
    ('Portugal'),
    ('Saudi Arabia'),
    ('Singapore'),
    ('South Africa'),
    ('South Korea'),
    ('Spain'),
    ('Sweden'),
    ('Switzerland'),
    ('Thailand'),
    ('United Arab Emirates'),
    ('United Kingdom'),
    ('United States')
)
update public.profiles p set country = c.name
  from canon c
 where p.country is not null and lower(btrim(p.country)) = lower(c.name) and p.country <> c.name;

update public.profiles set country = null
 where country is not null
   and country not in ('Argentina', 'Australia', 'Austria', 'Belgium', 'Brazil', 'Canada', 'Chile', 'China', 'Colombia', 'Denmark', 'Finland', 'France', 'Germany', 'Hong Kong', 'India', 'Indonesia', 'Ireland', 'Israel', 'Italy', 'Japan', 'Kenya', 'Malaysia', 'Mexico', 'Netherlands', 'New Zealand', 'Nigeria', 'Norway', 'Philippines', 'Poland', 'Portugal', 'Saudi Arabia', 'Singapore', 'South Africa', 'South Korea', 'Spain', 'Sweden', 'Switzerland', 'Thailand', 'United Arab Emirates', 'United Kingdom', 'United States');

alter table public.profiles
  add constraint profiles_country_known check (country is null or country in ('Argentina', 'Australia', 'Austria', 'Belgium', 'Brazil', 'Canada', 'Chile', 'China', 'Colombia', 'Denmark', 'Finland', 'France', 'Germany', 'Hong Kong', 'India', 'Indonesia', 'Ireland', 'Israel', 'Italy', 'Japan', 'Kenya', 'Malaysia', 'Mexico', 'Netherlands', 'New Zealand', 'Nigeria', 'Norway', 'Philippines', 'Poland', 'Portugal', 'Saudi Arabia', 'Singapore', 'South Africa', 'South Korea', 'Spain', 'Sweden', 'Switzerland', 'Thailand', 'United Arab Emirates', 'United Kingdom', 'United States'));
