#!/bin/sh
# KindleOS launcher. Called from the Library (documents/KindleOS.sh) and KUAL.
#  1. starts the kosd kernel if it isn't running
#  2. installs/updates the shell into mesquite and registers the app
#  3. opens KindleOS on top of the stock UI

# the Library starts this with no PATH exported; kosd and its tools need one
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}"

ROOT="${KOS_ROOT:-/mnt/us/kindleos}"
APP_ID=com.andrythebeast.kindleos
WAF="${KOS_WAF:-/var/local/mesquite/kindleos}"
DB=/var/local/appreg.db
LOG=$ROOT/logs/start.log

mkdir -p "$ROOT/logs"
echo "--- $(date) start" >> "$LOG"

# KindleOS is being updated (kernel/swap.go): wait until its files lie in place.
SWAP="$ROOT/cache/swap"; SWAPLOCK="${KOS_SWAPLOCK:-/tmp/kindleos-swap}"
alive() { A=$(cat "$1" 2>/dev/null); [ -n "$A" ] && kill -0 "$A" 2>/dev/null; }
if [ -z "$KOS_SWAP" ]; then
    i=0
    while alive "$SWAPLOCK/pid" && [ $i -lt 300 ]; do sleep 1; i=$((i + 1)); done
fi

# One start at a time: tapped twice, two of them started kosd twice and copied
# the shell into itself. The second waits for the first, then finds all done.
# (In /tmp, so a power cut leaves nothing; one whose start is gone is taken.)
LOCK="${KOS_LOCK:-/tmp/kindleos-start}"
i=0
until mkdir "$LOCK" 2>/dev/null; do
    P=$(cat "$LOCK/pid" 2>/dev/null)
    if [ -n "$P" ]; then
        kill -0 "$P" 2>/dev/null && [ $i -lt 1500 ] || rm -rf "$LOCK"
    elif [ $i -ge 25 ]; then
        rm -rf "$LOCK"
    fi
    usleep 200000 2>/dev/null || sleep 1
    i=$((i + 1))
done
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT
trap 'exit 1' INT TERM HUP

# 0. An update the power cut short: it goes on, or back, before anything of it
# is started. What starts then may be another start.sh than this one.
if [ -z "$KOS_SWAP" ] && [ -f "$SWAP/run.sh" ] && ! alive "$SWAPLOCK.watch"; then
    case "$(cat "$SWAP/state" 2>/dev/null)" in
        copying*|moving*|trying*|backing*)
            echo "an update was cut short" >> "$LOG"
            if sh "$SWAP/run.sh" "$ROOT" --resume >> "$ROOT/logs/update.log" 2>&1; then
                rm -rf "$LOCK"
                KOS_SWAP=1; export KOS_SWAP
                exec sh "$ROOT/bin/start.sh" --reinstall
            fi ;;
    esac
fi

# 1. Kernel ---------------------------------------------------------------
if ! pidof kosd >/dev/null 2>&1; then
    chmod +x "$ROOT/bin/kosd" 2>/dev/null
    cd "$ROOT" || exit 1
    nohup "$ROOT/bin/kosd" -root "$ROOT" >> "$ROOT/logs/kosd.log" 2>&1 &
    # wait for it to answer (max ~6 s)
    i=0
    while [ $i -lt 30 ]; do
        [ -f "$ROOT/config/token" ] && wget -q -O /dev/null http://127.0.0.1:8017/api/ping 2>/dev/null && break
        usleep 200000 2>/dev/null || sleep 1
        i=$((i + 1))
    done
fi

# 2. Shell into mesquite (only copied when the version changed) ----------
UPDATED=0
if [ ! -f "$WAF/VERSION" ] || ! cmp -s "$ROOT/ui/VERSION" "$WAF/VERSION" || [ "$1" = "--reinstall" ]; then
    rm -rf "$WAF"
    cp -r "$ROOT/ui" "$WAF"
    UPDATED=1
    echo "shell installed to $WAF" >> "$LOG"
    # every script and style gets a stamp, so the browser takes the new ones
    # without having to end (kernel/reload.go)
    STAMP=$(date +%s)
    sed -i -e "s/\(src=\"[^\"?]*\.js\)\"/\1?b=$STAMP\"/g" -e "s/\(href=\"[^\"?]*\.css\)\"/\1?b=$STAMP\"/g" "$WAF/index.html"
fi
# Hand the shell its kernel token (readable only by local pages).
if [ -f "$ROOT/config/token" ]; then
    echo "window.KOS_TOKEN=\"$(cat "$ROOT/config/token")\";" > "$WAF/token.js"
fi

sqlite3 "$DB" <<SQL
INSERT OR IGNORE INTO interfaces(interface) VALUES('application');
INSERT OR IGNORE INTO handlerIds(handlerId) VALUES('$APP_ID');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('$APP_ID','lipcId','$APP_ID');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('$APP_ID','command','/usr/bin/mesquite -l $APP_ID -c file://$WAF/');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('$APP_ID','supportedOrientation','U');
SQL

# mesquite keeps old pages cached until it restarts. Killing it while
# KindleOS is the open app made the app manager show an error dialog that
# stayed stuck on screen and took every touch (seen on the device,
# 2026-12-17), so close KindleOS the normal way first: open the Kindle Home,
# then restart mesquite once KindleOS is no longer in front.
in_front() { [ "$(lipc-get-prop com.lab126.appmgrd activeApp 2>/dev/null)" = "$APP_ID" ]; }
# First the quick way: KindleOS is open, and loads itself again in its place.
if [ $UPDATED = 1 ] && pidof mesquite >/dev/null 2>&1 && in_front; then
    if "$ROOT/bin/kosd" -root "$ROOT" -ask reload -stamp "$STAMP" >> "$LOG" 2>&1; then
        echo "the shell loaded itself again" >> "$LOG"
        exit 0
    fi
fi
if [ $UPDATED = 1 ] && pidof mesquite >/dev/null 2>&1; then
    # that Home may have been stopped to free memory: wait until it can be
    # opened (asked 13 s after its start it couldn't, KindleOS stayed in front,
    # and the dialog came: 2026-12-23). The file tells kosd to stop nothing
    # meanwhile (kernel/stock.go).
    mkdir -p "$ROOT/cache"; echo "$$" > "$ROOT/cache/stock-wait"
    sh "$ROOT/bin/stock.sh" --wait
    for try in 1 2; do
        lipc-set-prop com.lab126.appmgrd start app://com.lab126.booklet.home >/dev/null 2>&1
        i=0
        while [ $i -lt 30 ] && in_front; do
            usleep 250000 2>/dev/null || sleep 1
            i=$((i+1))
        done
        [ $i = 30 ] || break
        echo "the Kindle's Home didn't open (try $try)" >> "$LOG"
    done
    sleep 1
    killall mesquite 2>/dev/null
    sleep 1
fi

# 3. Open it --------------------------------------------------------------
sleep 2
nohup lipc-set-prop com.lab126.appmgrd start "app://$APP_ID" >/dev/null 2>&1 &
if [ $UPDATED = 1 ]; then
    # Amazon's Home, just started, can come out on top: look a few times
    (
        for look in 1 2 3 4 5; do
            sleep 5
            front="$(lipc-get-prop com.lab126.appmgrd activeApp 2>/dev/null)"
            case "$front" in
                "$APP_ID") ;;
                ""|*KPPMainApp*|*booklet.home*)
                    echo "'$front' is in front, not KindleOS: opening it again" >> "$LOG"
                    lipc-set-prop com.lab126.appmgrd start "app://$APP_ID" >/dev/null 2>&1 ;;
                *) break ;; # a book: the owner is somewhere else by now
            esac
        done
    ) &
fi
rm -f "$ROOT/cache/stock-wait"
exit 0
