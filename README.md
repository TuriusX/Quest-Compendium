<p align="center">
  <a href="https://questcompendium.com/"><img src="Marketing_Website_Files/icon.png" width="84" alt="Quest Compendium home"></a>
</p>

<h1 align="center">Quest Compendium</h1>

<p align="center">
  Ask about your screen. Follow the answer in your Quest Log.
</p>

<p align="center">
  <strong><a href="https://apps.microsoft.com/detail/9NN4DDKMD1X3">Microsoft&nbsp;Store</a></strong> ·
  <a href="https://github.com/TuriusX/Quest-Compendium/releases/latest/download/Quest-Compendium-Setup.exe">Windows&nbsp;installer</a> ·
  <a href="https://github.com/TuriusX/Quest-Compendium-Decky">Steam&nbsp;Deck</a> ·
  <a href="https://quest-compendium-890629309063.us-east1.run.app/">Open&nbsp;web&nbsp;app</a> ·
  <a href="https://questcompendium.com/guides/">Browse&nbsp;guides</a>
</p>

![Windows overlay showing where to find the Whetstone Knife in Elden Ring, with the first of three steps complete](docs/readme/limgrave.png)

*“Where is the Whetstone Knife?” In this illustrated [Limgrave](https://questcompendium.com/guides/elden-ring/limgrave/) example, you’ve found the cellar. Now open the chest and try the skill.*

## Your first question in [1.0](https://github.com/TuriusX/Quest-Compendium/releases/latest)

Start a game on Windows and open **Ask**. Edit a suggested question, type your own, or hold your talk button and ask out loud. Choose **See how screenshots work** for a free example. It uses an illustration and never captures your screen.

- **Show what you see.** Include a screenshot of a puzzle, map or inventory. Read the answer over your game or listen while you play.
- **Check the answer.** See when a web search ran, open cited sources and watch a video when one is available.
- **Keep your place.** Click the gold **Q** to open the Quest Log beside your answer. Check off steps, follow up on one you’re stuck on or detach the log onto a second screen.

<details>
<summary><strong>See the Quest Log in Baldur’s Gate 3</strong></summary>

![Illustrated example showing the Quest Log beside a plan for rescuing the gnomes and fighting Nere in Grymforge](docs/readme/grymforge.png)

[Read the Grymforge walkthrough](https://questcompendium.com/guides/baldur-s-gate-3/grymforge/)

</details>

## Install

| Where you play | Get started |
| --- | --- |
| Windows 10 or 11 | [Microsoft Store](https://apps.microsoft.com/detail/9NN4DDKMD1X3) or [download the installer](https://github.com/TuriusX/Quest-Compendium/releases/latest/download/Quest-Compendium-Setup.exe) |
| Steam Deck | [Install the Decky Loader plugin](https://questcompendium.com/steam-deck/) |
| Phone or second screen | [Open the web app](https://quest-compendium-890629309063.us-east1.run.app/) in your browser |

The Store handles updates for Store installs. The direct installer updates through [GitHub Releases](https://github.com/TuriusX/Quest-Compendium/releases). Windows may show a SmartScreen warning for the unsigned installer.

## More ways to play

- Open **Guides** to look up an area. You can also read the [walkthroughs](https://questcompendium.com/guides/) in a browser without installing anything.
- Check **Worth getting here** for nearby equipment, spells and quests. Select a Steam achievement for help unlocking it.
- Tap your controller shortcut for the in-game menu or hold it to talk. Xbox, PlayStation and DirectInput controllers are supported.
- When streaming through GeForce NOW or Xbox Cloud Gaming, Quest Compendium can identify the game inside the streaming app.
- Switch games without mixing up conversations. Edit what the app remembers about your playthrough or turn memory off.
- Choose a narrator or use the standard voice. The app supports English, Spanish, Portuguese, German, French, Russian, Japanese, Korean and Chinese.

## Free and Premium

| Plan | Questions per day |
| --- | --- |
| Guest, no sign-in | 3 |
| Free account | 5 |
| Premium · $4.99/month or $39.99/year | 25, with unused questions carrying over up to 100 |

One account works on Windows, Steam Deck and the web. Sign in to sync your playthrough and Quest Log across devices.
The monthly plan includes a seven-day free trial. [Compare plans](https://questcompendium.com/#pricing)

## Privacy

- Screenshots of your game are taken only when you ask, and for a quick location check when a game starts or you come
  back to it. They go to the Quest Compendium server and on to Google's Gemini to produce the answer.
- It never reads your Steam login. Your achievements come from your public Steam profile or Steam's own files on your PC.
- Your playthrough and quest log are kept in your account when you're signed in, and you can delete a playthrough
  everywhere.

See the [privacy policy](https://quest-compendium-890629309063.us-east1.run.app/privacy).

## How it works

Answers are written by Google's Gemini models, given your game, where you are, your recent conversation and (when you
include one) a screenshot, and they search the web when a question needs it. Sources are listed under the answer, so
you can check them.

## Feedback

Use 👍 / 👎 or **Report** under any answer in the app, join the [Discord](https://discord.gg/WxdgNMXWyg), or open an
[issue](https://github.com/TuriusX/Quest-Compendium/issues) here.

## Built with

React, Vite, Tailwind CSS and Electron for the app; Node.js and Express on Google Cloud Run for the server; Firebase
(sign-in and database); Google's Gemini models for answers; Stripe for Premium.

Much of the code was written with the help of AI assistants (Claude, Gemini and OpenAI Codex), directed and
tested by the maintainer.
