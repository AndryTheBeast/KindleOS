#!/bin/sh
# Start KindleOS with the Kindle: writes or removes one Upstart job.
# Usage: autostart.sh on|off|status   (Settings > Advanced runs it too)
# The job lies on the Kindle's system partition, which is made writable for a
# moment, as other jailbreak tools do. Nothing of Amazon's is changed.
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}"
CONF="${KOS_BOOT_CONF:-/etc/upstart/kindleos.conf}"
case "$1" in
on)
    mntroot rw >/dev/null 2>&1
    # The job opens KindleOS and ends: it doesn't hold kosd, so stopping the
    # Java framework (Free memory) or updating KindleOS doesn't touch it.
    cat > "$CONF" <<'JOB'
# KindleOS opens when the Kindle starts. Written by KindleOS (Settings > Advanced).
# To stop it: turn it off there or in KUAL, put an empty file named NOBOOT in
# the kindleos folder, or delete this file.
description "KindleOS"
start on started framework
task
exec /bin/sh /mnt/us/kindleos/bin/boot.sh
JOB
    ok=$?
    sync
    mntroot ro >/dev/null 2>&1
    if [ $ok -ne 0 ] || ! grep -q boot.sh "$CONF" 2>/dev/null; then echo "could not write $CONF"; exit 1; fi
    echo "KindleOS will start with the Kindle"
    ;;
off)
    if [ -e "$CONF" ]; then
        mntroot rw >/dev/null 2>&1
        rm -f "$CONF"
        sync
        mntroot ro >/dev/null 2>&1
    fi
    if [ -e "$CONF" ]; then echo "could not remove $CONF"; exit 1; fi
    echo "KindleOS boot start removed"
    ;;
status)
    if [ -e "$CONF" ]; then echo on; else echo off; fi
    ;;
*)
    echo "usage: $0 on|off|status"; exit 1 ;;
esac
