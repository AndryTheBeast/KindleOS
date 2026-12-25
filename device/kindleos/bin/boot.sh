#!/bin/sh
# Opens KindleOS once after the Kindle started. Run by the Upstart job
# /etc/upstart/kindleos.conf (see autostart.sh), never by hand.
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}"
ROOT="${KOS_ROOT:-/mnt/us/kindleos}"
BOOT_ID="${KOS_BOOT_ID:-/proc/sys/kernel/random/boot_id}"
WAIT="${KOS_BOOT_WAIT:-120}"
MAX=3   # as in kernel/boot.go

# the books' disk may come up after the interface
i=0
while [ ! -f "$ROOT/bin/start.sh" ] && [ $i -lt "$WAIT" ]; do sleep 1; i=$((i + 1)); done
[ -f "$ROOT/bin/start.sh" ] || exit 0
mkdir -p "$ROOT/logs" "$ROOT/config"
say() { echo "--- $(date) boot: $1" >> "$ROOT/logs/start.log"; }

# The job runs each time the Java framework starts, and KindleOS itself stops
# and starts that (Free memory). Only the first time after a restart counts.
id="$(cat "$BOOT_ID" 2>/dev/null)"
if [ -n "$id" ] && [ "$id" = "$(cat "$ROOT/config/boot-id" 2>/dev/null)" ]; then exit 0; fi
echo "$id" > "$ROOT/config/boot-id"
if pidof kosd >/dev/null 2>&1; then exit 0; fi

if [ -f "$ROOT/NOBOOT" ]; then say "the file NOBOOT is there: not starting"; exit 0; fi
n="$(cat "$ROOT/config/boot-tries" 2>/dev/null)"
case "$n" in ''|*[!0-9]*) n=0 ;; esac
if [ "$n" -ge $MAX ]; then say "$n starts didn't go well: not starting (open KindleOS from the Library)"; exit 0; fi
echo $((n + 1)) > "$ROOT/config/boot-tries"

# until the app manager names the app in front, nothing can be opened
i=0
while [ $i -lt "$WAIT" ] && [ -z "$(lipc-get-prop -s com.lab126.appmgrd activeApp 2>/dev/null)" ]; do sleep 1; i=$((i + 1)); done
say "the Kindle is up after $i s: opening KindleOS"
sleep "${KOS_BOOT_SETTLE:-5}"
exec sh "$ROOT/bin/start.sh"
