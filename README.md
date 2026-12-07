# Quest Compendium

Stop alt-tabbing to a wiki. Quest Compendium sits over your game on Windows: hold a button, ask out loud, and the answer
pops up beside the game, read aloud, while you keep playing. It knows the game you started, where you are in it and what
you've done, for any game.

**[Microsoft Store](https://apps.microsoft.com/detail/9NN4DDKMD1X3)** ·
**[Direct download](https://github.com/TuriusX/Quest-Compendium/releases/latest/download/Quest-Compendium-Setup.exe)** ·
**[Steam Deck plugin](https://github.com/TuriusX/Quest-Compendium-Decky)** ·
**[Web app](https://questcompendium.com)**

![Quest Compendium beside Elden Ring: the quest log with what to do now, a warning before a point of no return, and what's worth getting in the area](docs/readme/quest-log.jpg)

## What it does

- **Answers over your game.** A small orb waits in a corner. Answers pop up beside it, are read aloud, and fold away
  when you're done, so you never leave the game.
- **Quick and Full.** **Quick**: hold the orb, a key or your controller's button and just say it, and a short answer is
  spoken in a few seconds. **Full**: the thorough answer, with steps, pictures, video and sources. One tap (or "tell me
  more") takes a quick answer to the full one.
- **Knows where you are.** It spots the game you start, works out where you are in it, and answers fit the spot you're
  standing in.
- **Answers about your screen.** A screenshot goes with your question, so it can read the map, the menu or the puzzle in
  front of you. Answers bring a picture or a video when that helps, and the sources they came from.
- **A quest log beside the game.** What to do now and next, what's worth getting in this area (with an item card for
  each: what it does, where and how to get it, its wiki page), and the achievements you can still earn here.
- **Achievement help.** Open any Steam achievement for how to get it and where, then ask about it or watch how it's done.
- **Your playthrough.** Answers remember your choices and finds, so they fit your run. Edit it or turn it off any time.
- **Play with a controller.** Pick one button as your Quest Compendium button: tap it for the quick menu over your game,
  hold it to talk. Xbox, PlayStation and D-input pads all work.
- **Immersive narrators.** Hear answers from a character of the game's world, in a voice picked for each game. Or keep
  it Standard.
- **Streaming too.** On GeForce NOW, Xbox Cloud Gaming and other streaming apps it works out which game you're playing.
- **Nine languages:** English, Spanish, Portuguese, German, French, Russian, Japanese, Korean and Chinese.

![An item card in the detached quest log: picture, rarity, what it does, where and how to get it, and its wiki page](docs/readme/item-card.jpg)

## Free and Premium

| | A day |
|---|---|
| Guest (no sign-in) | 3 full answers and 6 quick answers |
| Free account | 5 full answers and 12 quick answers |
| Premium, $4.99 a month or $39.99 a year | 25 full answers and 50 quick answers, unused ones carry over |

The monthly plan has a 7-day free trial. Signing in also keeps your playthrough (conversations, quest log, what you've done) on
all your devices. One account works on Windows, the web app and Steam Deck.

## Install

- **Microsoft Store:** [Quest Compendium](https://apps.microsoft.com/detail/9NN4DDKMD1X3). The Store keeps it up to date.
- **Direct download:** [Quest-Compendium-Setup.exe](https://github.com/TuriusX/Quest-Compendium/releases/latest/download/Quest-Compendium-Setup.exe).
  It isn't code-signed yet, so Windows SmartScreen may warn you: choose **More info**, then **Run anyway**. The app
  updates itself. Every version is on the [Releases](../../releases) page.
- **Steam Deck:** see the [Quest Compendium Decky plugin](https://github.com/TuriusX/Quest-Compendium-Decky).
- **Phone, console or any browser:** the [web app](https://questcompendium.com), nothing to install.

Windows 10 or 11. Settings has **Start with Windows** if you want it ready whenever you play.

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
[issue](../../issues) here.

## Built with

React, Vite, Tailwind CSS and Electron for the app; Node.js and Express on Google Cloud Run for the server; Firebase
(sign-in and database); Google's Gemini models for answers; Stripe for Premium.

Much of the code was written with the help of AI assistants (Claude, by Anthropic, and Google AI Studio), directed and
tested by the maintainer.
