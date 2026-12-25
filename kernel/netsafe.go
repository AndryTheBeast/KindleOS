package main

import (
	"errors"
	"net"
	"net/http"
	"os"
	"syscall"
	"time"
)

// errLocalAddr is returned when an outgoing request would reach this device
// (kosd's own API, kosbridge through a tunnel) or a link-local address such
// as a cloud metadata service.
var errLocalAddr = errors.New("local addresses are not allowed")

// noInternet: the simulator as it is without Wi-Fi (KOS_OFFLINE=1,
// tools/page-sweep.js --offline). These requests ask no proxy, so shutting
// that off didn't stop them.
var noInternet = os.Getenv("KOS_OFFLINE") != ""

var errNoInternet = errors.New("connect: network is unreachable (KOS_OFFLINE)")

// blockedIP reports addresses that fetches on the user's behalf must not
// reach. Private LAN addresses stay allowed: a NAS or an intranet page is a
// fair thing to send to the Kindle.
func blockedIP(ip net.IP) bool {
	return ip.IsLoopback() || ip.IsUnspecified() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsInterfaceLocalMulticast() || ip.IsMulticast()
}

// safeTransport checks the address after DNS resolution, at dial time, so a
// name that resolves to 127.0.0.1 is refused as well as the literal address.
// allowLoopback is for tests, whose servers listen on 127.0.0.1.
func safeTransport(allowLoopback bool) *http.Transport {
	d := &net.Dialer{
		Timeout: 15 * time.Second,
		Control: func(network, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			ip := net.ParseIP(host)
			if ip == nil {
				return errLocalAddr
			}
			if noInternet && !ip.IsLoopback() {
				return errNoInternet
			}
			if blockedIP(ip) && !(allowLoopback && ip.IsLoopback()) {
				return errLocalAddr
			}
			return nil
		},
	}
	return &http.Transport{
		DialContext:           d.DialContext,
		TLSHandshakeTimeout:   15 * time.Second,
		ResponseHeaderTimeout: 20 * time.Second,
		MaxIdleConns:          4,
		IdleConnTimeout:       30 * time.Second,
	}
}

// isLocalErr reports whether err came from the address check.
func isLocalErr(err error) bool { return err != nil && errors.Is(err, errLocalAddr) }
