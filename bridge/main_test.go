package main

import (
	"context"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// A forgotten folder after --trial must never open the real window. The test
// runs itself again as kosbridge, because a refusal ends the program.
func TestTrialNeedsAFolder(t *testing.T) {
	if a, ok := os.LookupEnv("KOSBRIDGE_TEST_ARGS"); ok {
		os.Args = append([]string{"kosbridge"}, strings.Fields(a)...)
		main()
		return
	}
	for _, a := range []string{"--trial", "window --trial", "--trial --dark", "window --trial="} {
		ctx, stop := context.WithTimeout(context.Background(), 10*time.Second)
		cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestTrialNeedsAFolder$")
		cmd.Env = append(os.Environ(), "KOSBRIDGE_TEST_ARGS="+a, "KOSBRIDGE_HOME="+t.TempDir())
		out, err := cmd.CombinedOutput()
		stop()
		if err == nil || !strings.Contains(string(out), "--trial needs a folder") {
			t.Errorf("%q wasn't refused: %v %s", a, err, out)
		}
	}
}
