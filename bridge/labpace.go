package main

// `kosbridge lab pace`: how fast everyday things are on the Kindle, from the finger to the
// screen (the Kindle's half: kernel/pace.go). One thing after the other, a job for each, so
// that a run that is broken off has kept what it had; the table goes to a file, and another
// run can be laid beside it (against=).

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type paceRow struct {
	ID         string  `json:"id"`
	First      float64 `json:"first"`
	FirstWorst float64 `json:"firstWorst"`
	Rest       float64 `json:"rest"`
	RestWorst  float64 `json:"restWorst"`
	Bursts     float64 `json:"bursts"`
	None       string  `json:"none,omitempty"`
	Error      string  `json:"error,omitempty"`
	Tries      any     `json:"tries,omitempty"`
}

type paceFile struct {
	Build string    `json:"build"`
	At    string    `json:"at"`
	Times int       `json:"times"`
	Rows  []paceRow `json:"rows"`
}

func readPace(p string) (map[string]paceRow, string, error) {
	b, err := os.ReadFile(p)
	if err != nil {
		return nil, "", err
	}
	var f paceFile
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, "", fmt.Errorf("%s isn't a table of `lab pace`", filepath.Base(p))
	}
	out := map[string]paceRow{}
	for _, r := range f.Rows {
		out[r.ID] = r
	}
	return out, f.Build, nil
}

// paceLine is one line of the table: the middle try and the slowest, and what it was before.
func paceLine(r paceRow, old *paceRow) string {
	if r.Error != "" {
		return fmt.Sprintf("%-16s  not measured: %s", r.ID, r.Error)
	}
	if r.None != "" {
		return fmt.Sprintf("%-16s  not here: %s", r.ID, r.None)
	}
	if r.First < 0 {
		return fmt.Sprintf("%-16s  nothing on the screen changed", r.ID)
	}
	s := fmt.Sprintf("%-16s %7.0f %7.0f   %7.0f %7.0f   %4.0f", r.ID, r.First, r.FirstWorst, r.Rest, r.RestWorst, r.Bursts)
	if old != nil && old.First >= 0 && old.Error == "" && old.None == "" {
		s += fmt.Sprintf("   was %5.0f %5.0f  (%+.0f, %+.0f)", old.First, old.Rest, r.First-old.First, r.Rest-old.Rest)
	}
	return s
}

// paceJob is a job that waits for a Kindle that is not asking just now: between two things it
// is busy for a while (a page begun anew, the drawing after a long measurement), and a table
// lost four of its lines to that (29 Dec 2026).
var paceAgain, paceAgains = 10 * time.Second, 6

func (c *labClient) paceJob(args map[string]any, wait time.Duration) (map[string]any, error) {
	for i := 0; ; i++ {
		r, err := c.job("pace", args, wait)
		if err == nil || i >= paceAgains || !strings.Contains(err.Error(), "isn't asking") {
			return r, err
		}
		time.Sleep(paceAgain)
	}
}

func (c *labClient) pace(args map[string]any) error {
	times := 10
	if n, ok := args["times"].(float64); ok {
		times = int(n)
	}
	if times < 1 || times > 30 {
		return errors.New("times is between 1 and 30")
	}
	by, _ := args["by"].(string)
	if by != "" && by != "page" && by != "glass" {
		return errors.New("by is page or glass")
	}
	var before map[string]paceRow
	if p, _ := args["against"].(string); p != "" {
		var build string
		var err error
		if before, build, err = readPace(expandHome(p)); err != nil {
			return err
		}
		fmt.Fprintf(c.out, "Beside build %s.\n", build)
	}
	var ids []string
	if l, ok := args["ids"].([]any); ok {
		for _, x := range l {
			if s, _ := x.(string); s != "" {
				ids = append(ids, s)
			}
		}
	}
	if len(ids) == 0 {
		r, err := c.paceJob(map[string]any{}, 60*time.Second)
		if err != nil {
			return err
		}
		l, _ := dataOf(r)["names"].([]any)
		for _, x := range l {
			if s, _ := x.(string); s != "" {
				ids = append(ids, s)
			}
		}
	}
	if len(ids) == 0 {
		return errors.New("the Kindle named nothing to measure")
	}
	out := paceFile{At: time.Now().Format("2006-01-02 15:04"), Times: times}
	file := ""
	fmt.Fprintf(c.out, "Milliseconds from the finger, the middle of %d tries and the slowest:\n%-16s %15s   %15s   %s\n", times, "", "first change", "at rest", "drawn in")
	failed := 0
	for _, id := range ids {
		n := times
		if (id == "start" || id == "wake") && n > 3 {
			n = 3 // (half a minute each)
		}
		var row paceRow
		ask := map[string]any{"id": id, "times": float64(n)}
		if by == "glass" {
			ask["by"] = by
		}
		r, err := c.paceJob(ask, time.Duration(120+45*n)*time.Second)
		if err != nil {
			row.Error = err.Error()
			failed++
		} else {
			b, _ := json.Marshal(dataOf(r))
			_ = json.Unmarshal(b, &row)
			if s, _ := dataOf(r)["build"].(string); s != "" {
				out.Build = s
			}
		}
		row.ID = id
		var old *paceRow
		if o, ok := before[id]; ok {
			old = &o
		}
		fmt.Fprintln(c.out, paceLine(row, old))
		out.Rows = append(out.Rows, row)
		// kept after each thing: a run broken off isn't lost
		if file == "" {
			if err := os.MkdirAll(c.dir, 0o755); err != nil {
				return err
			}
			file = filepath.Join(c.dir, "pace-"+strings.ReplaceAll(time.Now().Format("150405"), ":", "")+".json")
		}
		b, _ := json.MarshalIndent(out, "", " ")
		if err := os.WriteFile(file, b, 0o644); err != nil {
			return err
		}
	}
	fmt.Fprintln(c.out, "Kept in "+file)
	if failed == len(ids) {
		return errors.New("nothing could be measured")
	}
	return nil
}
