# Luvo Site Check (WordPress plugin)

Checks a WordPress site for common security mistakes and for instructions hidden for AI tools in its posts and
comments. Everything runs on the site's own server; it contacts no other service and changes nothing.

- Download: [luvo-site-check.zip](luvo-site-check.zip) → WordPress: Plugins > Add New > Upload Plugin.
- Then: Tools > Luvo Site Check > Run check.
- English, with a Dutch translation.
- License: **GPL-2.0-or-later** (this folder only; the rest of this repository is PolyForm Noncommercial).

Try it without a server, in WordPress Playground on your own computer:

```
npx @wp-playground/cli server --mount=./luvo-site-check:/wordpress/wp-content/plugins/luvo-site-check --blueprint=./test-blueprint.json --login
```

The test blueprint adds three posts (one with invisible Unicode text, one with a hidden element and an HTML comment
that address an AI, one clean) and an `.env` and `backup.sql` in the site folder, so every kind of finding shows.
