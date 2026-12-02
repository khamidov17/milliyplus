-- Phone numbers were stored in whatever shape each entry point happened to
-- produce: "+998900000001", "998900000002" (no +), "8613900123456". The same
-- human could therefore be stored two different ways and never compare equal,
-- which is what let a B2B invite create a duplicate ghost profile instead of
-- upgrading the real account.
--
-- The previous workaround compared only the LAST 9 DIGITS. That is unsafe
-- across country codes and this platform already has both: the Chinese
-- +8613900123456 and an Uzbek +998900123456 share the tail 900123456 while
-- being two unrelated people — tail matching would hand one person's invites,
-- group membership and login reconciliation to the other.
--
-- Fix: store one canonical +<countrycode><subscriber> form everywhere, so
-- lookups are exact-equality instead of fuzzy suffix guessing.
--   - >= 10 digits (country code already present) -> '+' || digits, unchanged
--   - exactly 9 digits (bare Uzbek local number)  -> '+998' || digits
--   - anything shorter is not a usable number     -> left alone for review
update profiles
set phone_number = case
  when length(regexp_replace(phone_number, '[^0-9]', '', 'g')) = 9
    then '+998' || regexp_replace(phone_number, '[^0-9]', '', 'g')
  else '+' || regexp_replace(phone_number, '[^0-9]', '', 'g')
end
where phone_number is not null
  and length(regexp_replace(phone_number, '[^0-9]', '', 'g')) >= 9
  and phone_number is distinct from (
    case
      when length(regexp_replace(phone_number, '[^0-9]', '', 'g')) = 9
        then '+998' || regexp_replace(phone_number, '[^0-9]', '', 'g')
      else '+' || regexp_replace(phone_number, '[^0-9]', '', 'g')
    end
  );

-- Two profiles must never claim the same phone number: it's the identity key
-- the Telegram login reconciliation and every B2B invite path match on, so a
-- duplicate means an invite (or a login) can silently attach to the wrong
-- account. Partial index — phone_number stays nullable, and any number of
-- profiles may legitimately have none yet.
create unique index if not exists profiles_phone_number_unique
  on profiles (phone_number)
  where phone_number is not null;
