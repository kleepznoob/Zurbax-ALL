# Zurbax Chat backend (Supabase)

Project `kbkdtitejsexeatyqwbn` (US East). The database schema and its
migration history live in the Supabase project (Database → Migrations):

- `zurbax_chat_schema` – profiles, servers, members, categories, channels, DMs, messages, reactions, friendships, all behind row level security
- `zurbax_chat_functions` – create/join server, invites, friend requests, DMs, the official "Zurbax Lounge" (invite code `zurbax`)
- `private_helpers` – membership checks in a non-exposed schema
- `signup_tickets` – accounts can only be created by the `zurbax-signup` function
- `counters_and_profile_helpers` – member counts and unread markers kept by triggers

`functions/zurbax-signup` creates `name@zurbax.com` accounts (3 per network
per day). If the `CPANEL_USER` and `CPANEL_TOKEN` function secrets are set, it
also creates the real mailbox (500 MB) on the zurbax.com mail server.

The client uses only the publishable key, which is safe to ship.
