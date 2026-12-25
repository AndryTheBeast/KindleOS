#!/bin/sh
# Fully stop KindleOS: back to the stock home screen, kernel stopped, stock
# screensaver restored.
ROOT="${KOS_ROOT:-/mnt/us/kindleos}"
lipc-set-prop com.lab126.powerd preventScreenSaver 0 2>/dev/null
# Amazon's programs, if Free memory had stopped them: its Home must run
# before it can be opened
mkdir -p "$ROOT/cache"; echo "$$" > "$ROOT/cache/stock-wait" # kosd stops nothing meanwhile
sh "$ROOT/bin/stock.sh" --wait
lipc-set-prop com.lab126.appmgrd start app://com.lab126.booklet.home 2>/dev/null
killall kosd 2>/dev/null
rm -f "$ROOT/cache/stock-wait"
# the Kindle's status bar, if KindleOS's full screen had paused it
start statusbar 2>/dev/null
# and its own lock picture, if KindleOS's had taken its place
case " $(lipc-get-prop -s com.lab126.blanket load 2>/dev/null) " in
    *" screensaver "*) ;;
    *) lipc-set-prop -s com.lab126.blanket load screensaver 2>/dev/null ;;
esac
exit 0
