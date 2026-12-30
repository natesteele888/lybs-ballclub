#!/bin/bash
# Puts the scheduler demo up at its own address (a Hosting preview channel) and
# opens it to the logins given. Run in Cloud Shell from a checkout of this branch:
#   DEMO_LOGINS="one@example.com two@example.com" bash scripts/schedule-demo/publish.sh
# The live site isn't deployed or changed. The only database changes are the
# schedDemo rule (added on top of the live rules, which must match main) and
# one key per login under schedDemo/.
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
elif python3 "$W/same.py" "$W/live.json" "$W/main.json"; then
  cp "$W/live.json" ~/rules-backup-before-schedule-demo.json
  $FB deploy --only database $P --non-interactive
  $FB database:get /.settings/rules $P -o "$W/after.json"
  python3 "$W/same.py" "$W/after.json" database.rules.json && echo "RULE LIVE AND CHECKED" || { echo "STOP: rules don't match. Put ~/rules-backup-before-schedule-demo.json back."; exit 5; }
else echo "STOP: the live rules are not the ones on main. Nothing changed."; exit 4; fi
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
