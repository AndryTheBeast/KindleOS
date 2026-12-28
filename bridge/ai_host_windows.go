//go:build windows

package main

// What the local AI needs to know about this computer, asked of Windows
// itself: how much memory it has, how much room the disk, what the model's
// program holds, and a way to make that program end with kosbridge.

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

var (
	k32                 = syscall.NewLazyDLL("kernel32.dll")
	pGlobalMemoryStatus = k32.NewProc("GlobalMemoryStatusEx")
	pDiskFree           = k32.NewProc("GetDiskFreeSpaceExW")
	pOpenProcess        = k32.NewProc("OpenProcess")
	pProcessMemory      = k32.NewProc("K32GetProcessMemoryInfo")
	pImageName          = k32.NewProc("QueryFullProcessImageNameW")
	pCreateJob          = k32.NewProc("CreateJobObjectW")
	pSetJob             = k32.NewProc("SetInformationJobObject")
	pAssignJob          = k32.NewProc("AssignProcessToJobObject")
)

// hostMemory is the computer's memory in bytes (0: not known).
func hostMemory() int64 {
	var m struct {
		Length uint32
		Load   uint32
		Total  uint64
		Rest   [6]uint64
	}
	m.Length = uint32(unsafe.Sizeof(m))
	if r, _, _ := pGlobalMemoryStatus.Call(uintptr(unsafe.Pointer(&m))); r == 0 {
		return 0
	}
	return int64(m.Total)
}

// diskFree is the room left for this user where dir is, or will be (0: not known).
func diskFree(dir string) int64 {
	for d := dir; ; d = filepath.Dir(d) {
		if _, err := os.Stat(d); err == nil {
			dir = d
			break
		}
		if filepath.Dir(d) == d {
			return 0
		}
	}
	p, err := syscall.UTF16PtrFromString(dir)
	if err != nil {
		return 0
	}
	var free uint64
	if r, _, _ := pDiskFree.Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(&free)), 0, 0); r == 0 {
		return 0
	}
	return int64(free)
}

func openProcess(pid int, access uint32) (syscall.Handle, bool) {
	h, _, _ := pOpenProcess.Call(uintptr(access), 0, uintptr(pid))
	return syscall.Handle(h), h != 0
}

// procMemory: what a process holds now, and the most it held.
func procMemory(pid int) (now, most int64) {
	h, ok := openProcess(pid, 0x1000) // PROCESS_QUERY_LIMITED_INFORMATION
	if !ok {
		return 0, 0
	}
	defer syscall.CloseHandle(h)
	var c struct {
		Size       uint32
		Faults     uint32
		PeakSet    uintptr
		Set        uintptr
		Pools      [4]uintptr
		Pagefile   uintptr
		PeakPagefl uintptr
	}
	c.Size = uint32(unsafe.Sizeof(c))
	if r, _, _ := pProcessMemory.Call(uintptr(h), uintptr(unsafe.Pointer(&c)), uintptr(c.Size)); r == 0 {
		return 0, 0
	}
	return int64(c.Set), int64(c.PeakSet)
}

// procPath is the program a process runs ("" when there is none, or it isn't ours to ask).
func procPath(pid int) string {
	h, ok := openProcess(pid, 0x1000)
	if !ok {
		return ""
	}
	defer syscall.CloseHandle(h)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if r, _, _ := pImageName.Call(uintptr(h), 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n))); r == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf[:n])
}

var aiJobs []syscall.Handle // kept open: when kosbridge ends, Windows ends what is in them

// aiTie makes the model's program end when kosbridge does, however that
// happens (ended in the Task Manager, a crash, the computer logging off): it
// would otherwise go on holding gigabytes of memory with nobody to stop it.
func aiTie(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	job, _, _ := pCreateJob.Call(0, 0)
	if job == 0 {
		return
	}
	var info struct {
		PerProcessUserTimeLimit int64
		PerJobUserTimeLimit     int64
		LimitFlags              uint32
		MinimumWorkingSetSize   uintptr
		MaximumWorkingSetSize   uintptr
		ActiveProcessLimit      uint32
		Affinity                uintptr
		PriorityClass           uint32
		SchedulingClass         uint32
		IoInfo                  [6]uint64
		ProcessMemoryLimit      uintptr
		JobMemoryLimit          uintptr
		PeakProcessMemoryUsed   uintptr
		PeakJobMemoryUsed       uintptr
	}
	info.LimitFlags = 0x2000 // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	const extendedLimitInformation = 9
	if r, _, _ := pSetJob.Call(job, extendedLimitInformation, uintptr(unsafe.Pointer(&info)), unsafe.Sizeof(info)); r == 0 {
		syscall.CloseHandle(syscall.Handle(job))
		return
	}
	h, ok := openProcess(cmd.Process.Pid, 0x0100|0x0001) // PROCESS_SET_QUOTA | PROCESS_TERMINATE
	if !ok {
		syscall.CloseHandle(syscall.Handle(job))
		return
	}
	defer syscall.CloseHandle(h)
	if r, _, _ := pAssignJob.Call(job, uintptr(h)); r == 0 {
		syscall.CloseHandle(syscall.Handle(job))
		return
	}
	aiJobs = append(aiJobs, syscall.Handle(job))
}
