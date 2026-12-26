#!/bin/sh
# Starts Amazon's programs that Free memory stopped (kernel/stock.go wrote
# which, last stopped last). For stop.sh, start.sh and KUAL: it works without
# kosd. Restarting the Kindle does the same.
#   --wait: come back only when Amazon's Home can be opened (its framework
#   needs 48 to 53 s on a Kindle 11th gen).
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}"
ROOT="${KOS_ROOT:-/mnt/us/kindleos}"
LIST="$ROOT/cache/stock-stopped"
framework_up() { [ "$(lipc-get-prop com.lab126.kaf frameworkStarted 2>/dev/null)" = 1 ]; }
home_up() {
    framework_up && pidof KPPMainApp >/dev/null 2>&1
}
wait_home() {
    i=0
    while [ $i -lt "$1" ] && ! home_up; do sleep 1; i=$((i + 1)); done
    [ $i = 0 ] || sleep 3
}
if [ ! -f "$LIST" ]; then
    # nothing was stopped, but it may still be starting (a restart, an update just before)
    [ "$1" != "--wait" ] || wait_home 60
    exit 0
fi
# As kosd does it: the last part stopped first, and in each part its own
# program before what had stopped along with it. After the framework nothing
# else until it's up: all at once it needs so long that the Kindle calls it a
# crash (105 s) and writes a report among the books.
jobs=""; group=""; last=""
while read -r part job; do
    [ -n "$job" ] || continue
    if [ "$part" = "$last" ]; then group="$group $job"; else jobs="$group $jobs"; group="$job"; last="$part"; fi
done < "$LIST"
jobs="$group $jobs"
again=""
for job in $jobs; do
    case "$job" in *[!A-Za-z0-9_.-]*) continue ;; esac
    start "$job" >/dev/null 2>&1 || again="$again $job"
    if [ "$job" = framework ]; then
        i=0
        while [ $i -lt 105 ] && ! framework_up; do sleep 1; i=$((i + 1)); done
    fi
done
# one that needed another first, or that runs already (then this does nothing)
if [ -n "$again" ]; then
    sleep 2
    for job in $again; do start "$job" >/dev/null 2>&1; done
fi
rm -f "$LIST"
[ "$1" != "--wait" ] || wait_home 110
exit 0
