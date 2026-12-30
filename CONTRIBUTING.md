# Helping with GameTable

GameTable is free and made in spare time, so answers can take a few days. Spanish or English, both are fine.

## Tell what went wrong

[Open an issue](https://github.com/mnavas/gametable/issues) with what you did, what you expected and what happened.
Add your system (Windows, Mac, Linux), the browser, and the TV if it was about the TV. `./gametable logs` often
shows the cause; remove anything private before pasting it.

**A security problem?** Don't open an issue. [Write to me](mailto:warionv@gmail.com?subject=GameTable%20security).

## Share an adventure

Make it in the app and export the campaign, or write it by hand: [bundle format](docs/BUNDLE_FORMAT.md).
To be included here, its text and pictures must be yours or have a license that allows sharing, named in a
`NOTICE.md` like [this one](content/adventures/the-sunless-shrine/NOTICE.md).

## Fix a translation

Every Spanish sentence is in [web/lib/es.ts](web/lib/es.ts), next to its English. For another language, open an issue
first: today the app expects exactly two.

## Change the code

[How to run it](README.md#working-on-it) · [Architecture](docs/architecture.md)

- For anything big, open an issue before writing it.
- New sentences in the interface need their Spanish; `npm run lint` finds the missing ones.
- What players must not see stays on the server. If you touch that, add a test.
- The website is made by `tools/build_site.py`. Don't edit `index.html` by hand.

By sending a change you agree to share it under the [MIT license](LICENSE).
