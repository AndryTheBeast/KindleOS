A full-screen dashboard for a Kindle on the wall or the fridge: a big clock and the date, the weather, today's events, the tasks due (tick them off right there) and tiles from **Home Assistant** on your home network.

Four events and four tasks fit; when there are more, the end of the line says so ("4 of 9"). The screen stays on while the Wall shows. The time changes each minute, the tiles every 5 minutes, and the screen gets a full refresh every hour.

**⋯** (bottom right): **Edit the wall**, **Refresh the screen**, **Leave the wall**.

**To connect Home Assistant:**

1. In Home Assistant, open your profile › Security › Long-lived access tokens › Create token.
2. On the Kindle, open **Wall → ⋯ → Edit the wall → Home Assistant**.
3. Type your Home Assistant's **Address** (for example `http://homeassistant.local:8123`) and paste the **Token**.
4. Tap **Save**.

The token stays on the Kindle and is never shown again. **Forget the token** removes it.

**Tiles.** In **Edit the wall**, tap **Add a tile** and find a light, sensor or switch. Each tile can **Move up**, **Move down** or be removed (**Remove the tile**). A tile shows a sensor (temperature, humidity, a door), or a light, switch or fan you turn on and off with a tap; a scene or script tile runs it. Locks and alarms are only shown, never worked from the wall.

- **A sensor with a number** (a temperature, humidity, power) draws its **last 24 hours** as a small line under its value, ending in a dot for now.
- **A thermostat** is a tile across the whole width: the temperature it aims for, the mode and the room now ("Heating · now 20.5°C"), with **−** and **+**. Each tap moves it by the thermostat's own step (usually half a degree) and the Wall tells Home Assistant once you stop tapping. It never goes past the thermostat's limits ("That's as warm as it goes").

**Show**: choose whether the wall shows **The weather**, **Today's events** and **Tasks due today**.

Not in the Kids profile.
