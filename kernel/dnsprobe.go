package main

import (
	"bufio"
	"context"
	"fmt"
	"golang.org/x/net/dns/dnsmessage"
	"net"
	"os"
	"strings"
	"time"
)

// dnsProbe looks name up n times each way: kosd's usual lookup, then each
// nameserver in /etc/resolv.conf asked directly for IPv4 and for IPv6, with
// and without the search domain. For the lab: what a flaky router does.
func dnsProbe(name string, n int) map[string]any {
	if n < 1 || n > 20 {
		n = 4
	}
	out := map[string]any{"name": name}
	try := func(r *net.Resolver, network, host string) string {
		var res []string
		for i := 0; i < n; i++ {
			ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
			start := time.Now()
			ips, err := r.LookupIP(ctx, network, host)
			cancel()
			ms := time.Since(start).Milliseconds()
			if err != nil {
				res = append(res, fmt.Sprintf("ERR %v (%d ms)", err, ms))
			} else {
				res = append(res, fmt.Sprintf("%d addr (%d ms)", len(ips), ms))
			}
		}
		return strings.Join(res, " | ")
	}
	out["kosd ip"] = try(net.DefaultResolver, "ip", name)
	out["kosd ip4"] = try(net.DefaultResolver, "ip4", name)
	f, err := os.Open(sysRoot + "/etc/resolv.conf")
	if err != nil {
		out["resolv.conf"] = err.Error()
		return out
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		fl := strings.Fields(sc.Text())
		if len(fl) < 2 || fl[0] != "nameserver" {
			continue
		}
		server := net.JoinHostPort(fl[1], "53")
		r := &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, "udp", server)
		}}
		out[fl[1]+" raw A"] = rawDNS(server, name, false)
		out[fl[1]+" raw A+EDNS"] = rawDNS(server, name, true)
		out[fl[1]+" ip4"] = try(r, "ip4", name+".")
		out[fl[1]+" ip6"] = try(r, "ip6", name+".")
	}
	return out
}

// rawDNS asks server for name's A record once and describes the answer as
// it came: the response code, flags and every record (with or without the
// EDNS0 record Go adds).
func rawDNS(server, name string, edns bool) string {
	n, err := dnsmessage.NewName(strings.TrimSuffix(name, ".") + ".")
	if err != nil {
		return err.Error()
	}
	b := dnsmessage.NewBuilder(nil, dnsmessage.Header{ID: uint16(time.Now().UnixNano()), RecursionDesired: true})
	b.EnableCompression()
	_ = b.StartQuestions()
	_ = b.Question(dnsmessage.Question{Name: n, Type: dnsmessage.TypeA, Class: dnsmessage.ClassINET})
	if edns {
		_ = b.StartAdditionals()
		var rh dnsmessage.ResourceHeader
		_ = rh.SetEDNS0(1232, dnsmessage.RCodeSuccess, false)
		_ = b.OPTResource(rh, dnsmessage.OPTResource{})
	}
	q, err := b.Finish()
	if err != nil {
		return err.Error()
	}
	c, err := net.DialTimeout("udp", server, 5*time.Second)
	if err != nil {
		return err.Error()
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(5 * time.Second))
	if _, err := c.Write(q); err != nil {
		return err.Error()
	}
	buf := make([]byte, 1500)
	k, err := c.Read(buf)
	if err != nil {
		return err.Error()
	}
	var p dnsmessage.Parser
	h, err := p.Start(buf[:k])
	if err != nil {
		return "unparsable: " + err.Error()
	}
	desc := fmt.Sprintf("rcode %v aa=%v tc=%v ra=%v", h.RCode, h.Authoritative, h.Truncated, h.RecursionAvailable)
	qs, _ := p.AllQuestions()
	for _, q := range qs {
		desc += fmt.Sprintf(" | Q %s %v", q.Name, q.Type)
	}
	for sec, list := range map[string]func() ([]dnsmessage.Resource, error){"AN": p.AllAnswers, "NS": p.AllAuthorities} {
		rs, err := list()
		if err != nil {
			desc += " | " + sec + " parse error: " + err.Error()
			continue
		}
		for _, r := range rs {
			desc += fmt.Sprintf(" | %s %s %v ttl %d %s", sec, r.Header.Name, r.Header.Type, r.Header.TTL, strings.TrimPrefix(fmt.Sprintf("%v", r.Body), "&dnsmessage."))
		}
	}
	return desc + fmt.Sprintf(" (%d bytes)", k)
}
