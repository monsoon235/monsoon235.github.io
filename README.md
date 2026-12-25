# [monsoon-cs.moe](https://monsoon-cs.moe/)

My personal blog, built with [Hugo](https://gohugo.io/) and hosted on Cloudflare Pages. The theme is written for this site and lives in this repository; there is no theme module or submodule.

## Layout

| Path | What it holds |
| --- | --- |
| `content/posts/<slug>/` | One folder per post: `index.md` (English), `index.zh.md` (Chinese) and its images. A post written in one language is shown as it is on the other language's site |
| `content/about/` | The About page |
| `data/publications.yaml` | Publication list shown on the About page |
| `layouts/` | Templates: pages at the top level, then `_partials/`, `_markup/` (render hooks) and `_shortcodes/` |
| `assets/` | Styles (`css/`), the script (`js/main.js`) and the avatar |
| `i18n/` | Interface strings, English and Chinese |
| `static/` | Files copied as they are: `CNAME`, `robots.txt` |
| `hugo.toml` | Site configuration |

## Develop

```sh
hugo server          # local preview at http://localhost:1313
hugo --gc --minify   # production build into ./public
```

Hugo extended is required. Pinned version: see `HUGO_VERSION` in `.github/workflows/pages.yml`.

## Deploy

Every pushed branch is built as a check. A push to `main` also publishes the result to the `gh-pages` branch, from which the site is served.

## Licensing

Posts and code are under two different source-available licenses, both of which exclude Anthropic and Claude; see [LICENSING.md](LICENSING.md). The About page and this README are exempt from both.
