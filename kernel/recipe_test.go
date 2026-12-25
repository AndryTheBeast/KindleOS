package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

const recipePage = `<!doctype html><html><head><title>Soup | Example Kitchen</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Example Kitchen"}</script>
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"WebPage","name":"Soup"},
 {"@type":["Recipe","NewsArticle"],"name":"Tomato &amp; Basil Soup","recipeYield":["4","4 bowls"],
  "totalTime":"PT1H15M",
  "recipeIngredient":["800 g tomatoes","1 <b>onion</b>","2 tbsp olive oil",""],
  "recipeInstructions":[
   {"@type":"HowToSection","name":"The soup","itemListElement":[
     {"@type":"HowToStep","text":"Chop the onion and soften it in the oil for 10 minutes."},
     {"@type":"HowToStep","text":"Add the tomatoes and simmer for 25 min."}]},
   {"@type":"HowToStep","text":"Blend, then stir in the basil."}]}
]}
</script></head><body><p>Long life story…</p></body></html>`

func TestExtractRecipe(t *testing.T) {
	u, _ := url.Parse("https://www.example.com/soup")
	r, err := ExtractRecipe([]byte(recipePage), u)
	if err != nil {
		t.Fatal(err)
	}
	if r.Title != "Tomato & Basil Soup" || r.Serves != 4 || r.Minutes != 75 || r.Site != "example.com" {
		t.Fatalf("head: %+v", r)
	}
	if strings.Join(r.Ingredients, "|") != "800 g tomatoes|1 onion|2 tbsp olive oil" {
		t.Fatalf("ingredients: %q", r.Ingredients)
	}
	want := "The soup: Chop the onion and soften it in the oil for 10 minutes.|Add the tomatoes and simmer for 25 min.|Blend, then stir in the basil."
	if strings.Join(r.Steps, "|") != want {
		t.Fatalf("steps: %q", r.Steps)
	}
	// instructions as one text block, yield as a number
	page := `<script type="application/ld+json">{"@type":"Recipe","name":"Toast","recipeYield":2,"recipeIngredient":["bread"],"recipeInstructions":"Toast the bread.<br>Butter it.\n\nEat."}</script>`
	r, err = ExtractRecipe([]byte(page), nil)
	if err != nil || r.Serves != 2 || strings.Join(r.Steps, "|") != "Toast the bread.|Butter it.|Eat." {
		t.Fatalf("text block: %+v %v", r, err)
	}
	// no recipe, a broken block, a recipe without steps
	for _, p := range []string{"<p>hi</p>", `<script type="application/ld+json">{oops</script>`,
		`<script type="application/ld+json">{"@type":"Recipe","name":"X","recipeIngredient":["a"]}</script>`} {
		if _, err := ExtractRecipe([]byte(p), nil); err == nil {
			t.Fatalf("found a recipe in %q", p)
		}
	}
}

func TestCookRoutes(t *testing.T) {
	k := newTestKernel(t)
	k.Drop.client = &http.Client{Transport: safeTransport(true), Timeout: 10 * time.Second}
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if r.URL.Path == "/soup" {
			_, _ = io.WriteString(w, recipePage)
			return
		}
		_, _ = io.WriteString(w, "<p>no recipe</p>")
	}))
	defer site.Close()
	h := k.Routes()
	c, out := kidsCall(t, h, k.Token, "POST", "/api/cook/fetch", `{"url":"`+site.URL+`/soup"}`)
	if c != 200 || out["title"] != "Tomato & Basil Soup" {
		t.Fatalf("fetch: %d %v", c, out)
	}
	var list []Recipe
	_ = k.KV.GetInto("cook", "recipes", &list)
	if len(list) != 1 || list[0].ID == "" || len(list[0].Steps) != 3 {
		t.Fatalf("saved: %+v", list)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cook/fetch", `{"url":"`+site.URL+`/plain"}`); c != 422 {
		t.Fatalf("no recipe: %d", c)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/cook/fetch", `{"url":"ftp://x"}`); c != 400 {
		t.Fatalf("not a web address: %d", c)
	}
	// the screen kept on, and let go
	c, out = kidsCall(t, h, k.Token, "POST", "/api/cook/awake", `{"on":true}`)
	if b, _ := json.Marshal(out["awake"]); c != 200 || string(b) != `["cooking"]` || !k.awake.on {
		t.Fatalf("awake: %d %v", c, out)
	}
	kidsCall(t, h, k.Token, "POST", "/api/cook/awake", `{"on":false}`)
	if len(k.awakeBy()) != 0 || k.awake.on {
		t.Fatal("still awake")
	}
}

func TestDropLinkMakesARecipe(t *testing.T) {
	k, base, phone := dropRig(t)
	k.Drop.client = &http.Client{Transport: safeTransport(true), Timeout: 10 * time.Second}
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, recipePage)
	}))
	defer site.Close()
	signIn(t, k, base, phone)
	code, out := dropPost(t, phone, base+"/drop/link", map[string]string{"url": site.URL + "/soup"}, true)
	if code != 200 {
		t.Fatalf("link: %d %v", code, out)
	}
	b, _ := json.Marshal(out["saved"])
	if !strings.Contains(string(b), `"kind":"recipe"`) || !strings.Contains(string(b), "3 steps") {
		t.Fatalf("saved: %s", b)
	}
}
