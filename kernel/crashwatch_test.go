package main

import (
	"testing"
	"time"
)

func TestCrashedIn(t *testing.T) {
	now := time.Date(2026, 12, 18, 12, 41, 50, 0, time.Local)
	crash := "261218:124148 appmgrd[1683]: I appmgr:SIGCHILD:exited_app=com.andrythebeast.kindleos,pid=20657,exitcode=139,abnormal_exit=1:\n"
	clean := "261218:124149 appmgrd[1683]: I appmgr:SIGCHILD:exited_app=com.andrythebeast.kindleos,pid=20700,exitcode=0,abnormal_exit=0:\n"
	other := "261218:124149 appmgrd[1683]: I appmgr:SIGCHILD:exited_app=com.lab126.booklet.reader,pid=1,exitcode=139,abnormal_exit=1:\n"
	cases := []struct {
		name, log string
		at        time.Time
		want      bool
	}{
		{"a crash just now", "noise\n" + crash + other, now, true},
		{"a clean exit after it", crash + clean, now, false},
		{"another app crashed", other, now, false},
		{"an old crash", crash, now.Add(5 * time.Minute), false},
		{"nothing", "noise\n", now, false},
	}
	for _, c := range cases {
		if got := crashedIn(c.log, c.at); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
	var r []time.Time
	for i := 0; i < 4; i++ {
		r = crashRecent(r, now.Add(time.Duration(i)*time.Minute))
	}
	if len(r) != 4 {
		t.Fatalf("four crashes in 4 min: %d", len(r))
	}
	if r = crashRecent(r, now.Add(20*time.Minute)); len(r) != 1 {
		t.Fatalf("after 20 min only the new one counts: %d", len(r))
	}
}
