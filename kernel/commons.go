package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"io"
	"net/http"
	"net/url"
	"path"
	"sort"
	"strconv"
	"strings"

	xdraw "golang.org/x/image/draw"
)

// Photos for the lock screen from Wikimedia Commons: free for everybody, no
// key. A search asks for the pictures Commons' own people marked as good ones
// first, then for all; who made each one and its licence stay with it.
//
//	GET  /api/backgrounds/photos?q=&from=  {photos: [{id, name, by, licence}], more}
//	GET  /api/backgrounds/photo.png?id=    a look, cut to the screen's shape
//	POST /api/backgrounds/photo {id}       a draft, as from Gemini
//
// Pictures come only from Wikimedia's two picture servers, asked for by their
// title: no address is ever taken from the page.

type photo struct {
	ID      string `json:"id"` // the file's title on Commons
	Name    string `json:"name"`
	By      string `json:"by"`
	Licence string `json:"licence"`
	url     string // at the width asked for
}

const photosAll = 100000 // from this offset on: every picture, not only the marked ones

var photoServers = []string{"https://upload.wikimedia.org/", "https://thumb.wikimedia.org/"}

func (b *Backgrounds) commons() string {
	return b.k.endpoint("commons", "https://commons.wikimedia.org")
}

func commonsErr(err error) error {
	return errors.New(strings.ReplaceAll(wikiOffline(err).Error(), "Wikipedia", "Wikimedia Commons"))
}

// photoAsk asks Commons for files with their pictures at a width.
func (b *Backgrounds) photoAsk(q url.Values, width int) (list []photo, next int, err error) {
	q.Set("action", "query")
	q.Set("format", "json")
	q.Set("formatversion", "2")
	q.Set("prop", "imageinfo")
	q.Set("iiprop", "url|size|mime|extmetadata")
	q.Set("iiextmetadatafilter", "Artist|LicenseShortName")
	q.Set("iiurlwidth", strconv.Itoa(width))
	var out struct {
		Continue struct {
			Next int `json:"gsroffset"`
		} `json:"continue"`
		Query struct {
			Pages []struct {
				Title string `json:"title"`
				Index int    `json:"index"`
				Info  []struct {
					URL    string `json:"url"`
					Thumb  string `json:"thumburl"`
					Mime   string `json:"mime"`
					Width  int    `json:"width"`
					Height int    `json:"height"`
					Meta   map[string]struct {
						Value any `json:"value"`
					} `json:"extmetadata"`
				} `json:"imageinfo"`
			} `json:"pages"`
		} `json:"query"`
	}
	if _, err := b.k.wikiGet(b.commons()+"/w/api.php?"+q.Encode(), &out); err != nil {
		return nil, 0, commonsErr(err)
	}
	pages := out.Query.Pages
	sort.SliceStable(pages, func(i, j int) bool { return pages[i].Index < pages[j].Index })
	for _, p := range pages {
		if len(p.Info) == 0 {
			continue
		}
		in := p.Info[0]
		if in.Mime != "image/jpeg" && in.Mime != "image/png" || in.Width < 500 || in.Height < 500 || in.Width > 3*in.Height || in.Height > 4*in.Width {
			continue // a small one, a long strip, or a kind the Kindle can't read
		}
		meta := func(k string) string {
			s, _ := in.Meta[k].Value.(string)
			return plainText(s)
		}
		u := in.Thumb
		if u == "" {
			u = in.URL
		}
		list = append(list, photo{ID: p.Title, Name: photoName(p.Title), By: cut(meta("Artist"), 60), Licence: cut(meta("LicenseShortName"), 40), url: u})
	}
	return list, out.Continue.Next, nil
}

// photoName is a file's title as a name: no "File:", no ending, no numbers
// that only the camera meant.
func photoName(title string) string {
	s := strings.TrimPrefix(title, "File:")
	s = strings.ReplaceAll(strings.TrimSuffix(s, path.Ext(s)), "_", " ")
	return cut(strings.TrimSpace(strings.Join(strings.Fields(s), " ")), 60)
}

// Photos is one page of what Commons finds; more is where the next one starts
// (0: there is none).
func (b *Backgrounds) Photos(words string, from int) (list []photo, more int, err error) {
	words = strings.TrimSpace(words)
	if words == "" {
		return nil, 0, errors.New("Say what the photo should show.")
	}
	if len([]rune(words)) > 200 {
		return nil, 0, errors.New("That is too long: 200 letters at most.")
	}
	// Commons reads "a:b" as an order to its search; here it is only words
	plain := strings.Map(func(r rune) rune {
		if strings.ContainsRune(`:"~*?\/<>{}[]|!`, r) {
			return ' '
		}
		return r
	}, words)
	ask := func(from int) ([]photo, int, error) {
		s := plain + " filetype:bitmap"
		if from < photosAll { // featured pictures and quality images
			s += " haswbstatement:P6731=Q63348049|P6731=Q63348069"
		}
		l, next, err := b.photoAsk(url.Values{"generator": {"search"}, "gsrnamespace": {"6"}, "gsrlimit": {"24"}, "gsroffset": {strconv.Itoa(from % photosAll)}, "gsrsearch": {s}}, 500)
		if next > 0 && from >= photosAll {
			next += photosAll
		} else if next == 0 && from < photosAll {
			next = photosAll
		}
		return l, next, err
	}
	have := map[string]bool{}
	for range 3 { // a page with next to nothing on it takes the next one too
		l, next, err := ask(max(0, from))
		if err != nil {
			if len(list) > 0 {
				return list, more, nil
			}
			return nil, 0, err
		}
		for _, p := range l {
			if !have[p.ID] {
				have[p.ID] = true
				list = append(list, p)
			}
		}
		from, more = next, next
		if len(list) >= 9 || next == 0 {
			break
		}
	}
	b.pmu.Lock()
	if b.looks == nil || len(b.looks) > 400 {
		b.looks = map[string]string{}
	}
	for _, p := range list {
		b.looks[p.ID] = p.url
	}
	b.pmu.Unlock()
	return list, more, nil
}

// photoGet brings one picture, from Wikimedia's own servers only.
func (b *Backgrounds) photoGet(ctx context.Context, u string) ([]byte, error) {
	ok := false
	for _, s := range photoServers {
		ok = ok || strings.HasPrefix(u, s)
	}
	if base := b.k.endpoint("commons", ""); base != "" {
		ok = ok || strings.HasPrefix(u, base+"/")
	}
	if !ok {
		return nil, errors.New("This photo can’t be read.")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return nil, errors.New("This photo can’t be read.")
	}
	req.Header.Set("User-Agent", "KindleOS/"+Version+" (https://github.com/AndryTheBeast/KindleOS; E-Ink reader)")
	resp, err := b.k.Drop.client.Do(req)
	if err != nil {
		return nil, commonsErr(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, commonsErr(saidNo{"Wikipedia", resp.StatusCode})
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, bgMaxBytes+1))
	if err != nil {
		return nil, commonsErr(errCutOff)
	}
	if len(raw) > bgMaxBytes {
		return nil, errors.New("This picture is larger than 8 MB.")
	}
	return raw, nil
}

// PhotoLook is a found photo as the lock screen would cut it, small.
func (b *Backgrounds) PhotoLook(ctx context.Context, id string, width int) (*image.Gray, error) {
	b.pmu.Lock()
	u := b.looks[id]
	b.pmu.Unlock()
	if u == "" {
		return nil, errors.New("no such photo")
	}
	raw, err := b.photoGet(ctx, u)
	if err != nil {
		return nil, err
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || cfg.Width*cfg.Height > bgMaxPixels {
		return nil, errors.New("This photo can’t be read.")
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, errors.New("This photo can’t be read.")
	}
	W, H := b.size()
	g := image.NewGray(image.Rect(0, 0, width, width*H/W))
	bgCover(g, img, xdraw.ApproxBiLinear)
	bgStretch(g)
	return g, nil
}

// Photo makes a draft of a photo on Commons, by its title.
func (b *Backgrounds) Photo(ctx context.Context, id string) (Background, error) {
	if !strings.HasPrefix(id, "File:") || len(id) > 400 || strings.Contains(id, "|") {
		return Background{}, errors.New("There is no such photo.")
	}
	l, _, err := b.photoAsk(url.Values{"titles": {id}}, 1920)
	if err != nil {
		return Background{}, err
	}
	if len(l) == 0 {
		return Background{}, errors.New("This photo is no longer on Wikimedia Commons.")
	}
	raw, err := b.photoGet(ctx, l[0].url)
	if err != nil {
		return Background{}, err
	}
	credit := []string{}
	for _, s := range []string{l[0].By, l[0].Licence, "Wikimedia Commons"} {
		if s != "" {
			credit = append(credit, s)
		}
	}
	return b.Add(raw, Background{Maker: "commons", Name: l[0].Name, Credit: strings.Join(credit, " · ")}, true)
}
