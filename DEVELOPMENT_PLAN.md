# Typing Speed Arena — Development Plan

## Starting point

The project folder is empty. There are no existing application files or Git repository to preserve.

## Phases

1. **Project structure:** Create `index.html`, `style.css`, and `script.js`. Link the files with relative paths so the app opens directly in a browser.
2. **Dashboard:** Build the sidebar, welcome header, four statistic cards, and typing panel. Use the supplied lavender and purple palette, accessible labels, and responsive layouts.
3. **Typing test:** Add difficulty and duration controls, passage selection, a start/restart flow, character highlighting, and a progress bar. Start timing on the first typed character. End when time expires or the passage is complete.
4. **Results:** Calculate WPM from correct characters divided by five and elapsed minutes. Calculate accuracy from correct characters divided by current typed characters. Guard against zero time and empty input. Show the final metrics and a Try Again button.
5. **Saved statistics:** Store completed results in LocalStorage. Show total tests, best and average WPM, and recent history. Use personal results for rankings if a leaderboard is provided. Add working navigation for statistics, achievements, settings, and about, with honest empty states where needed.
6. **Responsive polish:** Check desktop, tablet, and mobile layouts. Verify keyboard navigation, focus indicators, readable contrast, and reduced-motion preferences.
7. **Final verification:** Test timing, accuracy, completion, restart, settings, persistence after refresh, navigation, and narrow screens. Check the browser console for errors.

## How to verify each phase

Open `index.html` in a browser after each phase. Check the relevant controls and browser console. For saved statistics, complete a test and refresh the page. For responsive layouts, resize the browser or use its device preview.

## Implementation notes

- Keep HTML, CSS, and JavaScript separate and use no build step or framework.
- Use a system font fallback if Google Fonts cannot load.
- Count correct and incorrect characters by comparing the current input with the passage at the same position. Deleting a character removes it from the current counts.
- Keep completed results separate from the live test. Restarting an unfinished test should not save a result.
- Explain important decisions in plain language as each phase is completed.
