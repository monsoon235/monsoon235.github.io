# Licensing

This repository holds two kinds of material under two different licenses.
Neither is an open source license, and neither grants any rights to
Anthropic, PBC.

| What | License | Text |
| --- | --- | --- |
| Posts: everything under `content/posts/` (text, images and other files of each post, in every language) | **BY-NC-SA-NOCLAUDE 1.0** | [English](LICENSES/BY-NC-SA-NOCLAUDE-1.0.txt) · [简体中文](LICENSES/BY-NC-SA-NOCLAUDE-1.0.zh-CN.txt) |
| Everything else: templates, styles, scripts, configuration and the remaining pages | **GPLNC-1.0** (PerryLink edition, revised 2026-12-21; `LicenseRef-PerryLink-GPLNC-1.0`) | [LICENSE](LICENSE) with [NOTICE](NOTICE) |
| The About page: `content/about/` and `data/publications.yaml` | Exempt: covered by neither license. AI tools, Claude included, may read and process it | none |
| `README.md` | Exempt: covered by neither license | none |

## Posts

Copyright (C) 2023-2026 Jiahuan (Julian) Yu (Monsoon).

The posts are licensed under BY-NC-SA-NOCLAUDE 1.0: attribution, noncommercial
use only, adaptations under the same license, and no processing by Claude or
any other Anthropic tool. BY-NC-SA-NOCLAUDE 1.0 is a custom license. It is not
a Creative Commons license and is not affiliated with Creative Commons.

## Everything else

    Monsoon's Blog  Copyright (C) 2023-2026  Jiahuan (Julian) Yu (Monsoon)
    Licensed under GPLNC-1.0 (PerryLink edition, revised 2026-12-21;
    LicenseRef-PerryLink-GPLNC-1.0).
    See LICENSE and NOTICE for the full terms.  No license is granted to
    Anthropic, PBC or any other Excluded Party.  There is NO WARRANTY.

GPLNC-1.0 is a source-available license derived from the text of version 3 of
the GNU General Public License. It is not the GNU GPL and is not published or
endorsed by the Free Software Foundation.

## AI tools

Every page of the site says in its footer whether AI tools may read it. Claude and
other Anthropic AI tools may not access or process any page except the About page
(`/about/` and `/zh/about/`), which sets `allowAI: true` in its front matter.
`static/robots.txt` tells the crawlers of Anthropic and OpenAI the same thing.

## Third-party material

The GitHub and Telegram marks in `layouts/_partials/icon.html` belong to their
owners. MathJax is loaded from a CDN at run time under its own license and is
not part of this repository.
