# Typing Speed Arena

[![Live demo](https://img.shields.io/badge/Live%20demo-Vercel-7040E8?style=flat-square&logo=vercel&logoColor=white)](https://typing-speed-arena.vercel.app/)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/CSS)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=17152E)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)

Typing Speed Arena is a responsive typing practice dashboard built with HTML, CSS, and vanilla JavaScript. Measure your typing speed and accuracy, review completed tests, and track your personal bests over time.

**[Try the live demo](https://typing-speed-arena.vercel.app/)**

## Features

- **Timed typing tests** with 15, 30, and 60 second options.
- **Three difficulty levels** with randomly selected passages.
- **Live feedback** including WPM, accuracy, character highlighting, and passage progress.
- **Performance summaries** showing final speed, accuracy, character counts, elapsed time, and personal best.
- **Personal statistics** with average WPM, a recent speed chart, and top results.
- **Test history** saved in browser LocalStorage and restored on refresh.
- **Achievements** based on completed tests and personal performance.
- **Responsive dashboard** with a collapsible navigation menu on smaller screens.

## Technologies

| Technology | Purpose |
| --- | --- |
| HTML5 | Page structure and accessible controls |
| CSS3 | Responsive layout, styling, and visual feedback |
| JavaScript | Typing engine, scoring, navigation, and statistics |
| LocalStorage | Browser based result persistence |
| Vercel | Live site hosting |

## Screenshots

Screenshots will be added here.

| Dashboard | Results and history |
| --- | --- |
| Placeholder for the dashboard screenshot | Placeholder for the results screenshot |

To add screenshots, save images in a `screenshots/` folder and replace the placeholders with Markdown image links.

## Installation

You need a modern web browser. Git is optional if you download the repository as a ZIP from GitHub.

```bash
git clone https://github.com/vek-codesXD/typing-speed-arena.git
cd typing-speed-arena
```

The application has no build step or runtime dependencies to install.

## Run locally

Open `index.html` in your browser. Choose a difficulty and duration, then start typing in the input field. The timer begins with your first character.

For a consistent local address, you can also run a local server if Python is installed.

```bash
python -m http.server 8000
```

Visit [http://localhost:8000](http://localhost:8000). Saved results belong to the browser and origin where you completed the tests.

## Project structure

```text
typing-speed-arena/
├── index.html             # Dashboard markup
├── style.css              # Dashboard styles and responsive layouts
├── script.js              # Typing tests, results, and storage
├── tests/
│   ├── dashboard.test.js  # Dashboard behavior tests
│   └── typing.test.js     # Timing and scoring tests
├── DEVELOPMENT_PLAN.md    # Original development plan
└── README.md              # Project documentation
```

## Automated tests

With Node.js installed, run the included tests from the project folder.

```bash
node --test tests/*.test.js
```

## Future improvements

- Add more passages and additional language options.
- Offer custom practice passages.
- Add longer term progress filters and result export.
- Expand keyboard and screen reader testing across devices.

## Author

Created by [vek-codesXD](https://github.com/vek-codesXD).
