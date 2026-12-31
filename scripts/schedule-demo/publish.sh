#!/bin/bash
# Puts the scheduler demo up at its own address (a Hosting preview channel) and
# opens it to the logins given. Run in Cloud Shell from a checkout of this branch:
#   DEMO_LOGINS="one@example.com two@example.com" bash scripts/schedule-demo/publish.sh
# The live site and the database rules aren't deployed or changed: it stops if the
# live rules aren't the ones here. The only database change is one key per login
# under schedDemo/.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${DEMO_LOGINS:?Give the logins}"
export GOOGLE_CLOUD_QUOTA_PROJECT=lybs-ballclub
FB="npx --yes firebase-tools@14"; P="--project lybs-ballclub"; W=~/schedule-demo-work; mkdir -p "$W"
before=$(curl -sf https://lybs-ballclub.web.app/sw.js | sha256sum; curl -sf https://lybs-ballclub.web.app/schedule.html | sha256sum)
$FB database:get /.settings/rules $P -o "$W/live.json"
git show origin/main:database.rules.json > "$W/main.json"
cat > "$W/same.py" <<'PY'
import json,sys
a,b=[json.load(open(x)) for x in sys.argv[1:3]]; sys.exit(0 if a==b else 1)
PY
if python3 "$W/same.py" "$W/live.json" database.rules.json; then echo "Rule already live."
else echo "STOP: the live rules are not this branch's. Bring database.rules.json level with main first. Nothing changed."; exit 4; fi
node scripts/schedule-demo/build.mjs "$W/out" "$W/key"
(cd "$W/out" && $FB hosting:channel:deploy schedule-demo --expires 30d $P --non-interactive)
python3 - "$W/key" $DEMO_LOGINS > "$W/logins.json" <<'PY'
import json,sys
k=open(sys.argv[1]).read().strip(); print(json.dumps({e.lower().replace('.',','):k for e in sys.argv[2:]}))
PY
chmod 600 "$W/logins.json"
$FB database:set /schedDemo "$W/logins.json" $P --force
rm -f "$W/logins.json" "$W/key"
$FB database:get /schedDemo --shallow $P | python3 -c "import json,sys; print('logins on the list:', len(json.load(sys.stdin)))"
after=$(curl -sf https://lybs-ballclub.web.app/sw.js | sha256sum; curl -sf https://lybs-ballclub.web.app/schedule.html | sha256sum)
[ "$before" = "$after" ] && echo "LIVE SITE UNCHANGED" || echo "CHECK: the live site's files differ from before."
