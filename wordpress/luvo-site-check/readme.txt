=== Luvo Site Check ===
Contributors: luvo
Tags: security, security check, headers, hidden text, prompt injection
Requires at least: 6.5
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Checks your site for common security mistakes and for instructions hidden for AI tools in your posts. Runs on your own server; nothing is sent anywhere.

== Description ==

Luvo Site Check looks at your site the way an attacker's scanner would, and tells you in plain words what to fix.

**Security basics**

* HTTPS, the certificate and when it expires, and whether http:// sends visitors on to https://
* Security headers: HSTS, clickjacking protection, Content-Security-Policy, X-Content-Type-Options, Referrer-Policy
* Software versions your server shows to everyone
* Files that must never be in your site folder: .env, .git, wp-config backups, database dumps and zip backups, .htpasswd, phpinfo pages, a public debug.log. It also tells you whether the web can actually fetch them.
* Whether your uploads folder lists all its files
* WordPress, plugins and themes with updates waiting, and whether your PHP version still gets security updates
* Risky settings: error messages shown to visitors, a user called "admin", file editing from the dashboard, XML-RPC

**Hidden instructions for AI tools**

More and more people let an AI assistant read web pages for them. Text that visitors do not see can give such an assistant orders ("ignore previous instructions…"). Luvo Site Check looks through your newest posts, pages and approved comments for invisible Unicode text, many zero-width characters, characters that reverse the reading direction, and HTML comments or hidden elements that address an AI.

**Private by design**

Every check runs on your own server. The plugin only asks your own site for its headers (loopback requests to your home page and a few files). It does not contact Luvo or any other service, stores nothing, changes nothing, and adds nothing to your pages. It runs only when an administrator presses the button.

Each finding says why it matters and how to fix it. The result is a grade from A to F. This check looks for known, common mistakes: it is no guarantee that your site cannot be hacked, and it does not test passwords, ports or the code of your plugins.

== Installation ==

1. Install and activate the plugin.
2. Go to Tools > Luvo Site Check and press Run check.

== Frequently Asked Questions ==

= Does it send my data anywhere? =

No. All checks run on your server. The only requests it makes go to your own site.

= Will it change my site? =

No. It only reads. Fixing what it finds is up to you or your host.

= Why does it check my posts for hidden text? =

AI assistants that read web pages can be steered by text that is invisible to people. If someone slipped such text into your content (for example through a hacked plugin or a comment), this shows you where.

== Screenshots ==

1. The report with a grade and what to fix.

== Changelog ==

= 1.0.0 =
* First version.
