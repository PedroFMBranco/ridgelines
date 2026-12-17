# Contributing

Thanks for helping. This is a small project with one maintainer, so focused changes are the easiest to review.

## Reporting a bug

Open an issue with your browser, your device and what you expected to see. If it's about a place or a poster, press **Copy link** in the app and paste the link: it reopens exactly what you had.

## Suggesting a change

For anything bigger than a small fix, open an issue first so we can agree on the approach. A new starting style or a missing mountain is a small fix.

## Pull requests

1. Fork the repository and branch from `main`.
2. Run the app. There is nothing to install or build:

```sh
python3 -m http.server -d docs
```

3. Keep the pull request to one change. Try it on a wide window and on a phone-sized one.
4. If you change how posters are drawn, save the same poster as PNG and as SVG and check that they match. `docs/poster.js` draws both. The preview has its own WebGL drawing in `docs/fast.js`, so check that it matches too.
5. If you change the terrain code, try a place on the edge of a 1-degree cell (such as 32.65° S, 70.01° W), one with big holes (Everest) and one with no GEM-15 data (Svalbard).
6. Write each commit subject as `type(scope): summary`, for example `fix: keep the title while the map moves`.
7. Say in the pull request what changed and why. A before and after picture helps.

Where things are: `docs/terrain.js` reads the terrain, `docs/poster.js` draws, `docs/fast.js` draws the preview, `docs/style.js` holds styles and fonts, `docs/controls.js` builds the colour and text controls, and `docs/app.js` ties the page together. `scripts/prepare.py` rebuilds the mountain list and the map tint. The libraries in `docs/vendor` are unmodified copies.

By contributing, you agree that your work is released under this repository's license (MIT, see [LICENSE](LICENSE)).

## Security

Please don't open a public issue for a security problem. Report it privately: on this repository's **Security** tab, choose **Report a vulnerability**, and say how to reproduce it.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
