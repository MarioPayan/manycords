# ManyCords — Chrome Web Store (English)

## Name

ManyCords

## Short description

Bring your server channels into one local reader, with collections and conversation lanes.

## Full description

Bring the Discord server channels you choose into one local reader. Build collections across servers, filter by source, search recent captured messages, and follow related messages through coloured conversation lanes. Read in English or Spanish, with light and dark themes. Marking a collection as read affects only this reader.

Keep your own Discord browser tab open to receive new activity. The extension saves only activity that tab receives for channels in your collections; it does not fetch existing history or save direct messages. The initial “All” collection includes all server channels your tab receives. Remove it to capture only a narrower selection. Capture can have gaps and is not a guaranteed archive.

Messages (including link previews and reaction counts: which emoji and how many, never who reacted), author names and IDs, avatar identifiers, channel and server names, your own Discord user ID (used to recognise mentions and replies to you) and your keywords stay in browser extension storage on your device. Captured data is never sent to us or any third party. The only network requests made by the extension are image loads from cdn.discordapp.com, media.discordapp.net and Discord’s link-preview image proxy (images-ext-1.discordapp.net, images-ext-2.discordapp.net) for avatars, server icons, custom reaction emoji, thumbnails and link previews. No analytics, and no additional account. Retention is configurable, with a default of 14 days; delete all captured data from the reader’s menu. Uninstalling deletes all stored data.

Capturing activity from the browser is not authorised by Discord and may violate its terms of service. Your account could be restricted or suspended. Use at your own risk. Read [Discord’s terms](https://discord.com/terms).

ManyCords is not affiliated with or endorsed by Discord Inc.

## Category suggestion

Productivity / Workflow & Planning

## Single-purpose statement

Provide a local reader for messages the user’s own Discord tab receives from channels selected in the user’s collections.

## Permission justifications

- `storage`: saves collections, reader preferences and local state on the device using the browser extension storage API.
- `unlimitedStorage`: allows the local message archive in extension-origin IndexedDB to grow beyond normal storage quotas. It does not upload or sync data.
- Host access to `https://discord.com/*`: observes messages and channel/server information already received by the user’s own Discord tab and relays collection-selected activity to the local reader. Access is not requested for other websites.
- `alarms`: runs on-device checks once a minute (capture health and retention cleanup) and closes the 30-second window that groups notifications. Nothing is sent over the network.
- `notifications`: shows a local system notification when a captured message mentions the user, replies to them or contains one of their keywords. It can be turned off in the reader’s menu.

No remote executable code is loaded; scripts and fonts are bundled with the extension.

## Data-usage disclosures

- Purpose: local reading of the channels selected by the user’s collections.
- Data handled on the device: messages (personal communications and website content) with their reaction counts (emoji and number only, no reactor identities), author names and IDs, avatar identifiers (personally identifiable information), and channel and server names (website content). Do not equate local processing with an absence of user data handling.
- Storage: browser extension storage on the device only, including extension-origin IndexedDB; no server storage or sync.
- Transmission: captured data is never sent to the developer or any third party. The only extension network requests are image loads from Discord’s CDN (cdn.discordapp.com, media.discordapp.net and Discord’s link-preview image proxy (images-ext-1.discordapp.net, images-ext-2.discordapp.net)) for avatars, server icons, custom reaction emoji, thumbnails and link previews. These image requests reach Discord; captured messages are not uploaded.
- Retention and deletion: configurable retention, 14 days by default; full captured-data deletion from the reader’s menu; uninstalling removes all stored data.
- No analytics or extension accounts. No selling, advertising use, unrelated use or creditworthiness use of data. Data is used only for the single purpose above.
- Privacy policy: publish docs/privacy.html on GitHub Pages and enter its actual public URL in the store’s privacy-policy field. Spanish translation: docs/privacy.es.html. Contact: the repository issues (https://github.com/MarioPayan/manycords/issues).

Submission check: the policy and listing describe the retention and full-deletion behaviour required by the release brief. Since v0.2.2 the build implements both: retention is configurable in the reader’s menu, and **Delete everything** removes all captured data, collections, keywords and settings (**Delete all messages** keeps collections and channel metadata). Verify both against the final build before certifying.

For data-type disclosures, declare personally identifiable information, personal communications and website content. Certify the use limitations above only after verifying the build being uploaded. Remote code: no. The [official Chrome privacy guidance](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) explains the fields and requires consistency with the privacy policy.
