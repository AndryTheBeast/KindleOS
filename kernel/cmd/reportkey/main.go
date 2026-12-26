// reportkey prints what the build carries of report.key (build.sh, build.ps1);
// nothing when there is none, and such a build says that it can't send reports.
//
//	go run ./cmd/reportkey [../report.key]
package main

import (
	"fmt"
	"os"

	"github.com/AndryTheBeast/KindleOS/kernel/reportkey"
)

func main() {
	p := "../report.key"
	if len(os.Args) > 1 {
		p = os.Args[1]
	}
	fmt.Print(reportkey.File(p))
}
