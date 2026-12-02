#!/bin/sh
# Copy the Zurbax Chat web app (shared with Zurbax OS) into app/.
set -e
cd "$(dirname "$0")"
rm -rf app && mkdir -p app/os/css app/os/js/apps app/os/vendor app/os/fonts app/chat
cp ../chat/index.html ../chat/chat.css ../chat/standalone.js ../chat/icon.svg ../chat/icon.png app/chat/
cp ../os/css/shell.css ../os/css/chat.css app/os/css/
cp ../os/js/core.js ../os/js/account.js app/os/js/
cp ../os/js/apps/chat.js app/os/js/apps/
cp ../os/vendor/supabase-2.49.4.js ../os/vendor/supabase-LICENSE app/os/vendor/
cp ../os/fonts/* app/os/fonts/
echo "app/ ready"
