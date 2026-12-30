**What stays on the Kindle:**

- All your notes, tasks, events, habits, journal, sketches, passes, recipes, decks and settings. They live in `kindleos/data` and `kindleos/config` on the Kindle drive, and your files in `kindleos/user`.
- Secrets (the Gemini API key, the kosbridge pairing token, the GitHub and Home Assistant tokens, the backup password or token, calendar subscription addresses, the App lock and Kids PINs) are kept in `config/secrets.json`. KindleOS can write them but never shows them again, and they are never put in a backup.
- When Claude reads your tasks, events and notes, the data goes from the Kindle to kosbridge on your computer and then to Claude as part of your chat. Every change asks you first.

**What goes on the network, and when:**

- **Your location’s coordinates**: Open-Meteo (weather, and city search). When the weather refreshes or you search a city.
- **App downloads and the catalog**: GitHub. When you use the Store.
- **A request for the day’s exchange rates (nothing about you, not even which currencies)**: exchangerate-api.com, or the European Central Bank. Once a day at most, after you have used Currency.
- **Calendar subscription addresses**: The calendar’s server. Every 3 hours on Wi-Fi, and when you refresh.
- **What you ask **Local AI**, what it reads of your tasks, events and notes for an answer, and what you told it to remember**: kosbridge on your computer (plain HTTP on your network), and no further: its AI runs there. When you chat with it, tap **Translate** or **Ask** with it, or try the test question.
- **The search words of a **Local AI** question, and nothing else of the chat**: DuckDuckGo (or your own search), and Wikipedia if that finds nothing; the two or three pages it reads see your internet address. When you tap **Look it up** or tell it to search, whether your computer answers or this Kindle; without asking only if **Look on the web** is **By itself**.
- **The day’s forecast, its first event, how many more and how many tasks are due**: Your computer, and no further. The evening before, if the morning brief is **In sentences**.
- **Your Gemini messages and key**: Google. When you chat with Gemini.
- **Words you marked, your question, and where they are from**: Your computer alone (its own AI), Google (Gemini), or your computer and from there Anthropic (Claude). When you tap **Translate** or ask a question. With **Only my computer** on, never Google or Anthropic.
- **What a background should show**: Google, or your computer and from there Anthropic. When you tap **Draw it with…** or **Make a picture with Gemini**. **Draw it here** stays on the Kindle; only a word that it doesn’t know goes to your own computer’s AI.
- **What a photo should show, and the photo you choose**: Wikimedia Commons. When you search in **Find a photo**.
- **A report you wrote**: GitHub, where only the developer reads it. When you tap **Send** in Support.
- **A look for a new version (nothing about you)**: GitHub. Once a day, unless you turned it off, and when you tap **Look now**.
- **Chat, sessions and approvals**: kosbridge on your computer (plain HTTP on your network). While the Claude app is open, or a task is running.
- **The files of your folder, in both directions; the names of the folders on this Kindle, how full it is and its battery**: kosbridge on your computer (plain HTTP on your network), and no further. While KindleOS is open, if you chose a folder there.
- **Backups**: Your WebDAV folder or private GitHub repository. Only if you set up Copy off the Kindle.
- **Home Assistant requests**: Your Home Assistant. While the Wall shows.
- **What you search and the articles you open**: Wikipedia (and Wikimedia’s feed for the featured article and On this day). When you use Wikipedia, or the Wikipedia widget is on Home. Only the words and titles go, with KindleOS’s name, never yours.
- **The pages you open in the Browser, and what you type into them; your searches**: Those sites; DuckDuckGo for searches. When you use the Browser. Sites see your internet address and that it is KindleOS.
- **A link you send with Receive, or a recipe link**: That web page. When you send or fetch it.
- **Notes, decks, recipes and books you Beam**: Another Kindle on your home network. When you beam.
- **Your pet’s name and how it looks, and this Kindle’s name**: A Kindle you paired (Beam, **Remember this Kindle**), on your home network. When you send the pet on a visit, or call it home.
- **What you typed to your pet, and a short card about the pet (its name, kind, age and mood, the day and the hour)**: Your computer, and no further: its AI runs there. When **Its voice** is **Local AI** and you tap **What do you think, …?** Nothing of your notes, books or calendar goes, and nothing of what you told the pet.
- **Words you look up that no dictionary on the Kindle has, or when you ask for Wiktionary**: Wiktionary. When you look such a word up.
- **Store apps' own requests**: The services those apps use. When you use them.

**Receive** opens a small page on your Wi-Fi only while the Receive screen is open, and only for phones that know the PIN. **Beam** only sends to addresses on your home network. While a Kindle is known (or a list is shared), a second small door stays open on your Wi-Fi for those Kindles only: each call must carry the key the two agreed on when they paired.

**Protecting the Kindle itself:** use App lock for private apps, the **If found** card on the lock screen, and Copy off the Kindle for backups.
