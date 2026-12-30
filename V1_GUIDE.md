# Typing Speed Arena · Solo Practice

V1 adds Race and Time challenges to the existing violet dashboard. All player data stays in the current browser. No account, server database or paid service is required.

## Run locally

Install Node.js 18 or newer, then run from the project folder:

~~~sh
node serve.js
~~~

Open http://127.0.0.1:8765. To use another port, run `node serve.js 8766`. The local server is for preview only. The static files can also be served by Vercel. Service workers require HTTPS or localhost and do not run when opening the HTML file directly.

## Play

- **Race** starts after a three-second countdown. Each three mistakes costs a heart. Five lost hearts end the race. Pause and resume whenever needed.
- **Time** lasts three minutes and continues while the tab is in the background. Finishing a passage advances to another.
- Choose a difficulty and category, then preview the passage before starting. Random selection avoids repeats until the eligible pool is exhausted. A deliberate library or replay selection can be reused.
- Backspace is allowed. A corrected mistake still counts toward accuracy and lost hearts.
- Results, profile statistics, achievements and the local Top 5 use completed matches only. A practice replay starts a new attempt, while record replay plays the saved input timeline.
- Settings include a nickname, theme, default difficulty, sounds and Vio messages. Export JSON before moving browsers. Import and reset create a local safety backup first.

## Scoring

WPM is the number of currently correct characters across the match divided by five and by elapsed minutes, rounded to the nearest whole number. Accuracy is correct insertion attempts divided by all insertion attempts, including corrected mistakes. The incorrect count is cumulative, so it can exceed the number of incorrect characters still visible. Paused race time is excluded. Time challenges stop at 180 seconds.

## Data and recovery

The new storage key is `typingSpeedArena.game.v1`. Compatible records from `typingSpeedArena.results.v1` are imported as legacy records without deleting the original. Unreadable data is left intact and saving is disabled until the player deliberately imports or resets. Checkpoints are saved roughly once a second during play. An interrupted race resumes paused; an interrupted Time challenge uses wall-clock time and may already have expired. Exiting or restarting intentionally discards the unfinished attempt.

## Offline and releases

After the first successful online load and service worker installation, the cached app can be opened offline. A new worker downloads its assets in the background and offers an update when ready. Finish or exit a match before applying the update. Bump the cache version in `sw.js` whenever releasing changed assets and update the version and release notes in the interface.

## Project files

~~~text
index.html         Application shell and accessible controls
style.css          Existing dashboard styles
arena.css          V1 styles and responsive layouts
script.js          Existing scoring utilities and legacy dashboard code
passages.js        60 built-in passages
game-engine.js     Clock, scoring, hearts and recovery rules
arena-data.js      Storage validation, migration and rotation
arena.js           Browser interface and game controller
sw.js              Offline asset cache and update lifecycle
serve.js           Local preview server
tests/             Node automated tests
~~~

## Verification

~~~sh
node --test tests/*.test.js
~~~

The tests cover scoring, countdowns, hearts, time limits, pause and recovery, storage validation and migration, passage rotation, markup and service worker cache behavior. For a release, also check Chrome and Edge on desktop and mobile, reload after a match, and test offline after the first load.

## Existing project audit

The original dashboard provided 15, 30 and 60-second tests, difficulty selection and browser-local history. Its styles, favicon assets and standalone scoring utilities remain in the project. V1 uses a separate controller and game engine for the blueprint's Race and fixed three-minute Time modes. Previous timed records remain available in the profile as legacy results. There are no simulated opponents or global leaderboard entries.

## Future roadmap

AI opponents, local multiplayer, Heart Battle and Respawn Arena remain outside V1.
