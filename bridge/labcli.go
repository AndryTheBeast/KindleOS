package main

// `kosbridge lab …`: the remote test lab from a terminal (see lab.go). The
// bridge must be running (`kosbridge run` in another terminal); the Kindle
// must have Self-test › Remote testing on.
//
//	kosbridge lab status
//	kosbridge lab facts | log [lines=200] | kv app=todo key=items
//	kosbridge lab screenshot name=home-paper [note="…"]   (PNG + caption saved)
//	kosbridge lab shell op=launch app=notes | op=tap label="New note" | op=type text=hi
//	kosbridge lab touch x=600 y=800 [ms=800] | swipe x1= y1= x2= y2= [ms=300]
//	kosbridge lab pace [ids=home,quick] [times=10] [against=<file>] [by=glass] | slow [over=50]
//	kosbridge lab lock [wake=60] [online=1] | wake | device [ids=status,fbink]
//	kosbridge lab selftest [suites=Notes,To-Do]   (waits for the run, prints the summary)
//	kosbridge lab install <release zip or kindleos folder>
//	kosbridge lab sheet [folder]                   (the contact sheet: index.html)
//
// Options: --out <folder> (where pictures go; default the bridge's lab/<date>),
// --timeout <seconds>.

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const labUsage = `kosbridge lab: the remote test lab (the Kindle needs Self-test › Remote testing on,
and this bridge running: kosbridge run)

  status                       is the Kindle asking? what is staged?
  facts                        battery, Wi-Fi, storage, firmware, build, screen
  log [lines=200]              the end of kosd.log
  kv app=<app> key=<key>       a stored value
  screenshot name=<n> [note=…] the E-Ink framebuffer as a PNG, saved with a caption
  shell op=<op> …              drive the shell: launch app= [params=…], home, back,
                               tap label=… | match=<regexp> | sel=<css> | x= y=,
                               hold label=…, type text= [field=] [enter=true],
                               theme value=paper|ink, contrast value=1..5, textscale value=1.2,
                               page dir=1|-1, where, text, eval js=…
  touch x= y= [ms=]            a real touch on the touchscreen (screen pixels). Seldom: about one
                               in a hundred crashes the Kindle's own screen server, and after
                               some crashes the Kindle restarts itself. shell op=tap is safe
  swipe x1= y1= x2= y2= [ms=]  a real drag
  cpu [ms=3000]                what keeps the processor busy, and how fast it runs
  pace [ids=home,quick] [times=10] [against=<file>] [by=glass]
                               how fast everyday things are: a tap by the page itself, then the
                               screen's own memory watched until it rests; kept as a file, and
                               laid beside an earlier one with against=. by=glass: a real touch
  slow [over=50]               kosd's own answers that took so many milliseconds or more
  proc pid=                    what one program is doing: its threads, children, open files
  touchrec [ms=5000]           record what a real finger sends (to calibrate touch)
  dns [name=] [n=4]            how kosd's DNS lookups go, and each server's raw answer
  crash                        crash the Kindle's browser under KindleOS (kosd should bring it back)
  fresh [must=1]               ask the page to begin anew, as when it takes too much memory
  syslog [lines=200] [match=] [back=N]  the Kindle's system log, lines with match= only;
                               back=1 is the newest archived one
  jobs [name=<job>]            every program and Upstart job; name= prints that job's file
  stock [op=state|stop|start|restore] [id=stats|web|reader|home|framework]
                               Free memory by hand: stop or start one of Amazon's programs
  lipc service= prop= [value=] [type=int|str]  read (or set) one of the Kindle's lipc properties
  lipc service=                list what a service has to read (r) and to set (w)
  lipc service= event=         send one event as that service does (com.lab126.hal magSensorClosed)
  lock [wake=60] | stay=1      lock the Kindle; the RTC wakes it after so many seconds;
                               stay=1: locked but awake, and it goes on answering;
                               online=1: "Stay online while locked" at the first wake-up
                               (after=45 seconds, every= its own pace; the log has the charge)
  wake                         wake and unlock it
  device [ids=a,b]             the On this Kindle checks (the automatic ones)
  ai [shape=smollm2-135m|smollm2-360m|small] [pieces=8] | model=<file in packs/ai>
                               what the Kindle's own AI costs there: a speaking model of
                               chance in that shape is written, measured and taken away
  selftest [suites=A,B]        run the self-test there and wait for the report
  install <zip|folder>         send a build; kosd restarts, and rolls back by itself
                               if the new one doesn't answer within 60 s
  pack <model> [as=<name>]     send a model for the Kindle's own AI (.ktm, .kte) into
                               kindleos/packs/ai; fetched in pieces, checked, and it goes on
                               where it stopped if the Wi-Fi dropped
  packs [rm=<name>]            what lies in kindleos/packs/ai; rm= takes one away
  sheet [folder]               write index.html, the contact sheet of the pictures

Options: --out <folder> for pictures (default: the bridge's lab/<date>), --timeout <s>.
`

// labPoll: how often `lab selftest` asks for the report (shorter in tests).
var labPoll = 20 * time.Second

type labClient struct {
	cfg *Config
	out io.Writer
	dir string // where pictures go
}

func (c *labClient) call(method, path string, body any, timeout time.Duration) (map[string]any, error) {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, localURL(c.cfg, path), rd)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Bridge-Token", c.cfg.HookToken)
	resp, err := (&http.Client{Timeout: timeout + 15*time.Second}).Do(req)
	if err != nil {
		return nil, errors.New("the bridge isn't running on this computer: start it with `kosbridge run`")
	}
	defer resp.Body.Close()
	var out map[string]any
	if err := json.NewDecoder(io.LimitReader(resp.Body, labMaxResult*2)).Decode(&out); err != nil {
		return nil, fmt.Errorf("the bridge answered %d", resp.StatusCode)
	}
	if e, _ := out["error"].(string); e != "" && resp.StatusCode != 200 {
		return nil, errors.New(e)
	}
	return out, nil
}

// job runs one command on the Kindle; a result that says it failed is an error.
func (c *labClient) job(cmd string, args map[string]any, timeout time.Duration) (map[string]any, error) {
	r, err := c.call("POST", "/lab/run", map[string]any{"cmd": cmd, "args": args, "timeout": int(timeout / time.Second)}, timeout)
	if err != nil {
		return nil, err
	}
	if ok, _ := r["ok"].(bool); !ok {
		e, _ := r["error"].(string)
		if e == "" {
			e = "the Kindle said no"
		}
		return r, errors.New(e)
	}
	return r, nil
}

func dataOf(r map[string]any) map[string]any {
	d, _ := r["data"].(map[string]any)
	if d == nil {
		d = map[string]any{}
	}
	return d
}

// labArgs turns key=value words into arguments: numbers, true/false and
// JSON ([…], {…}) keep their type; ids= and suites= are comma lists.
func labArgs(words []string) (map[string]any, []string) {
	args := map[string]any{}
	var rest []string
	for _, w := range words {
		k, v, ok := strings.Cut(w, "=")
		if !ok || k == "" {
			rest = append(rest, w)
			continue
		}
		switch {
		case k == "ids" || k == "suites":
			list := []any{}
			for _, x := range strings.Split(v, ",") {
				if x = strings.TrimSpace(x); x != "" {
					list = append(list, x)
				}
			}
			args[k] = list
		case v == "true" || v == "false":
			args[k] = v == "true"
		case strings.HasPrefix(v, "[") || strings.HasPrefix(v, "{"):
			var j any
			if json.Unmarshal([]byte(v), &j) == nil {
				args[k] = j
			} else {
				args[k] = v
			}
		default:
			// a number, unless it has a leading zero (a PIN, "007")
			if n, err := strconv.ParseFloat(v, 64); err == nil && (len(v) == 1 || v[0] != '0' || v[1] == '.') {
				args[k] = n
			} else {
				args[k] = v
			}
		}
	}
	return args, rest
}

var labNameRe = regexp.MustCompile(`[^a-z0-9._-]+`)

// shot saves a screenshot result as NNN-name.png with its caption beside it.
func (c *labClient) shot(r map[string]any, name, note string) (string, error) {
	b64, _ := r["file"].(string)
	if b64 == "" {
		return "", errors.New("the Kindle sent no picture")
	}
	png, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(png) == 0 {
		return "", errors.New("the picture couldn't be read")
	}
	if err := os.MkdirAll(c.dir, 0o755); err != nil {
		return "", err
	}
	n := 1
	if ents, err := os.ReadDir(c.dir); err == nil {
		for _, e := range ents {
			if strings.HasSuffix(e.Name(), ".png") {
				n++
			}
		}
	}
	slug := strings.Trim(labNameRe.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if slug == "" {
		slug = "screen"
	}
	base := fmt.Sprintf("%03d-%s", n, slug)
	p := filepath.Join(c.dir, base+".png")
	if err := os.WriteFile(p, png, 0o644); err != nil {
		return "", err
	}
	cap := dataOf(r)
	cap["name"], cap["note"], cap["file"] = name, note, base+".png"
	b, _ := json.MarshalIndent(cap, "", "  ")
	_ = os.WriteFile(filepath.Join(c.dir, base+".json"), b, 0o644)
	return p, nil
}

func (c *labClient) print(v any) {
	b, _ := json.MarshalIndent(v, "", "  ")
	fmt.Fprintln(c.out, string(b))
}

func cmdLab(words []string, out io.Writer) error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	c := &labClient{cfg: cfg, out: out, dir: filepath.Join(dataDir(), "lab", time.Now().Format("2006-01-02"))}
	timeout := 60 * time.Second
	var plain []string
	for i := 0; i < len(words); i++ {
		switch w := words[i]; {
		case w == "--help" || w == "-h":
			// asked, not done: "selftest --help" once started a two-hour run
			fmt.Fprint(out, labUsage)
			return nil
		case (w == "--out" || w == "--timeout") && i+1 < len(words):
			if w == "--out" {
				c.dir, _ = filepath.Abs(expandHome(words[i+1]))
			} else if n, e := strconv.Atoi(words[i+1]); e == nil && n > 0 {
				timeout = time.Duration(n) * time.Second
			}
			i++
		case strings.HasPrefix(w, "--out="):
			c.dir, _ = filepath.Abs(expandHome(strings.TrimPrefix(w, "--out=")))
		case strings.HasPrefix(w, "--timeout="):
			if n, e := strconv.Atoi(strings.TrimPrefix(w, "--timeout=")); e == nil && n > 0 {
				timeout = time.Duration(n) * time.Second
			}
		default:
			plain = append(plain, w)
		}
	}
	if len(plain) == 0 || plain[0] == "help" {
		fmt.Fprint(out, labUsage)
		return nil
	}
	cmd := plain[0]
	args, rest := labArgs(plain[1:])
	switch cmd {
	case "status":
		r, err := c.call("GET", "/lab/status", nil, 5*time.Second)
		if err != nil {
			return err
		}
		c.print(r)
		return nil
	case "sheet":
		dir := c.dir
		if len(rest) > 0 {
			dir, _ = filepath.Abs(expandHome(rest[0]))
		}
		p, n, err := labSheet(dir)
		if err != nil {
			return err
		}
		fmt.Fprintf(out, "Contact sheet of %d screens: %s\n", n, p)
		return nil
	case "screenshot":
		name, _ := args["name"].(string)
		note, _ := args["note"].(string)
		r, err := c.job("screenshot", args, timeout)
		if err != nil {
			return err
		}
		p, err := c.shot(r, name, note)
		if err != nil {
			return err
		}
		fmt.Fprintln(out, p)
		return nil
	case "install":
		if len(rest) == 0 {
			return errors.New("install what? kosbridge lab install dist/KindleOS-<version>.zip")
		}
		return c.install(rest[0])
	case "pack":
		if len(rest) == 0 {
			return errors.New("pack what? kosbridge lab pack <model.ktm|model.kte> [as=<name on the Kindle>]")
		}
		return c.pack(rest[0], args)
	case "pace":
		if len(rest) > 0 {
			return fmt.Errorf("unexpected %q: arguments are key=value", rest[0])
		}
		return c.pace(args)
	case "selftest":
		if len(rest) > 0 {
			return fmt.Errorf("unexpected %q: a full run takes no words, a part is suites=\"Notes,To-Do\"", rest[0])
		}
		return c.selftest(args)
	}
	if len(rest) > 0 {
		return fmt.Errorf("unexpected %q: arguments are key=value", rest[0])
	}
	r, err := c.job(cmd, args, timeout)
	if err != nil {
		return err
	}
	if s, ok := dataOf(r)["text"].(string); ok && (cmd == "log" || cmd == "syslog" || cmd == "jobs") {
		fmt.Fprint(out, s)
		return nil
	}
	c.print(r["data"])
	return nil
}

// install stages a build, has the Kindle fetch what changed, and waits for
// the restarted kosd to say how it went (it rolls back on its own if the new
// one doesn't come up within 60 s).
func (c *labClient) install(from string) error {
	abs, _ := filepath.Abs(expandHome(from))
	st, err := c.call("POST", "/lab/stage", map[string]any{"path": abs}, 30*time.Second)
	if err != nil {
		return err
	}
	fmt.Fprintf(c.out, "Staged build %v (%v files) from %s\n", st["build"], st["files"], abs)
	r, err := c.job("install", nil, 10*time.Minute)
	if err != nil {
		return err
	}
	d := dataOf(r)
	if same, _ := d["same"].(bool); same {
		fmt.Fprintln(c.out, "The Kindle already runs this build.")
		return nil
	}
	n, _ := d["bytes"].(float64)
	fmt.Fprintf(c.out, "The Kindle fetched the %v files that differ (%.1f MB) and checked each one.\n", d["changed"], n/(1<<20))
	if sim, _ := d["sim"].(bool); sim {
		fmt.Fprintln(c.out, "Simulator: nothing was replaced.")
		return nil
	}
	fmt.Fprintln(c.out, "kosd restarts now (it rolls back by itself if the new one doesn't answer within 60 s)...")
	id, _ := r["id"].(string)
	done, err := c.call("POST", "/lab/await", map[string]any{"id": id + ".done", "timeout": 240}, 240*time.Second)
	if err != nil {
		return err
	}
	c.print(done["data"])
	if ok, _ := done["ok"].(bool); !ok {
		e, _ := done["error"].(string)
		return errors.New("the install didn't take: " + e)
	}
	return nil
}

// pack sends a model for the Kindle's own AI: staged here, fetched by the
// Kindle in pieces into kindleos/packs/ai, and checked there.
func (c *labClient) pack(from string, args map[string]any) error {
	abs, _ := filepath.Abs(expandHome(from))
	as, _ := args["as"].(string)
	st, err := c.call("POST", "/lab/pack", map[string]any{"path": abs, "as": as}, 5*time.Minute)
	if err != nil {
		return err
	}
	size, _ := st["size"].(float64)
	fmt.Fprintf(c.out, "Staged %v (%.1f MB, sha256 %v)\nThe Kindle fetches it now: about a minute for every 20 MB...\n", st["name"], size/(1<<20), st["sha"])
	r, err := c.job("pack", map[string]any{"name": st["name"], "sha": st["sha"], "size": size}, 45*time.Minute)
	if err != nil {
		return err
	}
	c.print(dataOf(r))
	return nil
}

// selftest starts a run in the Kindle's Self-test app and waits for its
// report (a full run takes about 40 minutes).
func (c *labClient) selftest(args map[string]any) error {
	key, params := "last", map[string]any{"run": true}
	if s, ok := args["suites"].([]any); ok && len(s) > 0 {
		key, params = "lastPartial", map[string]any{"only": s}
	}
	before := 0.0
	if r, err := c.job("kv", map[string]any{"app": "selftest", "key": key}, 30*time.Second); err == nil {
		if v, ok := dataOf(r)["value"].(map[string]any); ok {
			before, _ = v["at"].(float64)
		}
	}
	if _, err := c.job("shell", map[string]any{"op": "launch", "app": "selftest", "params": params}, 30*time.Second); err != nil {
		return err
	}
	fmt.Fprintln(c.out, "The self-test is running on the Kindle...")
	limit := time.Now().Add(6 * time.Hour) // a full run on the Kindle takes hours
	for time.Now().Before(limit) {
		time.Sleep(labPoll)
		r, err := c.job("kv", map[string]any{"app": "selftest", "key": key}, 30*time.Second)
		if err != nil {
			fmt.Fprintln(c.out, "  (asking again: "+err.Error()+")")
			continue
		}
		v, _ := dataOf(r)["value"].(map[string]any)
		at, _ := v["at"].(float64)
		if v == nil || at == before {
			continue
		}
		counts := map[string]int{}
		var failed []string
		tests, _ := v["tests"].([]any)
		for _, t := range tests {
			m, _ := t.(map[string]any)
			s, _ := m["state"].(string)
			counts[s]++
			if s == "fail" {
				failed = append(failed, fmt.Sprintf("%v: %v — %v", m["suite"], m["name"], m["detail"]))
			}
		}
		left, _ := v["left"].(float64) // a run that was stopped
		fmt.Fprintf(c.out, "%d passed, %d failed, %d skipped, %d not run (%d tests).\n", counts["pass"], counts["fail"], counts["skip"], counts["notrun"]+counts["pending"]+int(left), len(tests)+int(left))
		for _, f := range failed {
			fmt.Fprintln(c.out, "  FAIL "+f)
		}
		// the timing report: the run's ten slowest tests
		type timed struct {
			ms   float64
			name string
		}
		var slow []timed
		for _, t := range tests {
			m, _ := t.(map[string]any)
			if ms, _ := m["ms"].(float64); ms > 0 {
				slow = append(slow, timed{ms, fmt.Sprintf("%v: %v", m["suite"], m["name"])})
			}
		}
		sort.SliceStable(slow, func(i, j int) bool { return slow[i].ms > slow[j].ms })
		if len(slow) > 10 {
			slow = slow[:10]
		}
		if len(slow) > 0 {
			fmt.Fprintln(c.out, "Slowest tests:")
		}
		for _, s := range slow {
			fmt.Fprintf(c.out, "  %6.1f s  %s\n", s.ms/1000, s.name)
		}
		if len(failed) > 0 {
			return fmt.Errorf("%d failed", len(failed))
		}
		return nil
	}
	return errors.New("no report after 6 hours")
}

// labSheet writes index.html in a folder of lab screenshots: every picture
// with its caption, for a person to look through.
func labSheet(dir string) (string, int, error) {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return "", 0, err
	}
	var names []string
	for _, e := range ents {
		if strings.HasSuffix(e.Name(), ".png") {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	var b strings.Builder
	b.WriteString(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>KindleOS on the Kindle</title><style>
body{font:15px/1.4 Georgia,serif;margin:2rem;color:#111;background:#f4f4f2}
h1{font-size:1.6rem;margin:0 0 .3rem}p.sub{margin:0 0 1.5rem;color:#444}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:1.5rem}
figure{margin:0;background:#fff;border:2px solid #111;border-radius:8px;padding:.6rem}
figure img{width:100%;display:block;border:1px solid #bbb;image-rendering:auto}
figcaption{margin-top:.5rem}figcaption b{display:block}figcaption span{color:#444;font-size:.9em}
</style></head><body>`)
	fmt.Fprintf(&b, "<h1>KindleOS on the Kindle</h1><p class=\"sub\">%d screens, taken from the E-Ink framebuffer by the remote test lab · %s</p><div class=\"grid\">",
		len(names), html.EscapeString(filepath.Base(dir)))
	for _, n := range names {
		var cap map[string]any
		if j, err := os.ReadFile(filepath.Join(dir, strings.TrimSuffix(n, ".png")+".json")); err == nil {
			_ = json.Unmarshal(j, &cap)
		}
		str := func(k string) string { s, _ := cap[k].(string); return s }
		title := str("name")
		if title == "" {
			title = strings.TrimSuffix(n, ".png")
		}
		var bits []string
		for _, k := range []string{"app", "theme"} {
			if s := str(k); s != "" {
				bits = append(bits, s)
			}
		}
		if t, ok := cap["textScale"].(float64); ok && t != 1 {
			bits = append(bits, fmt.Sprintf("text %d%%", int(t*100+0.5)))
		}
		if c, ok := cap["contrast"].(float64); ok && c != 2 {
			bits = append(bits, fmt.Sprintf("contrast %d", int(c)))
		}
		if s := str("at"); s != "" {
			bits = append(bits, s)
		}
		fmt.Fprintf(&b, `<figure><a href="%s"><img src="%s" alt="%s" loading="lazy"></a><figcaption><b>%s</b><span>%s</span>`,
			html.EscapeString(n), html.EscapeString(n), html.EscapeString(title), html.EscapeString(title), html.EscapeString(strings.Join(bits, " · ")))
		if note := str("note"); note != "" {
			fmt.Fprintf(&b, "<span><br>%s</span>", html.EscapeString(note))
		}
		b.WriteString("</figcaption></figure>")
	}
	b.WriteString("</div></body></html>\n")
	p := filepath.Join(dir, "index.html")
	return p, len(names), os.WriteFile(p, []byte(b.String()), 0o644)
}
