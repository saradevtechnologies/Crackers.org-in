-- 0008: (replaced) first-time password check
--   An earlier version added user_has_password(). It can't tell first-time set-up apart, because Supabase
--   stores a password hash even for invited and mobile-only logins, so the app no longer uses it.
--   This removes it if it was installed. Safe to run any number of times.

drop function if exists user_has_password(uuid);
