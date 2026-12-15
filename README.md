# <img src="extension/src/icons/goobi-48.png" width="38" alt=""> Goobi

**Five conversations worth your time.** Collect X posts in a Chrome side panel, put the people who keep coming back first, and finish your list for the day.

**[Download Goobi for Chrome ↓](https://github.com/JohnRiceML/tab-butler/raw/refs/heads/main/downloads/goobi-chrome.zip)** · [First-run guide](docs/flows/x-onboarding.md) · [Privacy](PRIVACY.md) · [Get help](https://github.com/JohnRiceML/tab-butler/issues/new)

Free, open source, and usable without an account, API key, or terminal. This is an unpacked desktop Chrome beta. AI features are optional and use paid API accounts.

## Install in Chrome

1. [Download the install ZIP](https://github.com/JohnRiceML/tab-butler/raw/refs/heads/main/downloads/goobi-chrome.zip) and extract it into a folder you’ll keep, such as **Documents → Goobi**. Use this download instead of GitHub’s green **Code** menu.
2. Paste `chrome://extensions` into Chrome’s address bar. Turn on **Developer mode** in the top right.
3. Click **Load unpacked**. Choose the extracted folder containing `manifest.json`. Keep the folder in place.
4. The welcome tab opens in **Free mode**. Click **Try a sample**. To reopen Goobi, click the puzzle piece in Chrome’s toolbar, pin Goobi and click its coral icon.

If your browser is managed and Developer mode is unavailable, check with your administrator. [Chrome’s installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [ZIP checksum](downloads/goobi-chrome.zip.sha256)

<p>
  <img src="docs/images/free.png" width="31%" align="top" alt="Free mode with the link box and Try a sample button">
  <img src="docs/images/sample.png" width="31%" align="top" alt="Daily Five with five fictional posts, stars, Skip and Done">
  <img src="docs/images/setup.png" width="31%" align="top" alt="Optional provider setup and cost disclosure">
</p>

## Your first five

Try the sample without connecting anything. Star a person, skip a post, then click **Done**. Choose **Exit sample** to start your own list.

- **Paste links.** On X, use Share → Copy link. Paste one public post link per line in Goobi. Add a space and a note after a link to remind yourself why it mattered.
- **Choose who comes first.** Click **Add posts**. Goobi organizes up to 50 links into five spots, one per author. Starred people come first, then newer posts. Open a handle to read and reply on X yourself.
- **Finish or replace a pick.** Done tracks progress locally. Skip brings in another eligible post. Undo restores your last change. Your list resets at local midnight. Stars stay until removed.

## What costs money?

| Feature | What you need |
| --- | --- |
| Free Daily Five, stars, notes, progress and sample | Just Chrome. Links stay local until you open them. |
| Automatic feed scoring and reply drafts | **Set up AI → Claude only** and your own billed Anthropic API key. |
| Optional Jev analysis with Claude drafts | TypeSafe and Anthropic API keys. |
| Optional public timeline and reply-history checks | Saved X handle and a compatible twitter241 RapidAPI plan. Provider quotas and charges vary. |

Chat subscriptions don’t cover API usage. With the copilot enabled, feed analysis can spend credits automatically. Drafts run on request. **Returning to Free mode leaves previously enabled integrations active.** Turn them off in Settings to stop scans.

### Automatic Daily Five

After setup, open Goobi on X. It starts with posts already loaded on the page. **Scan page** checks what’s available. With authorized X data access and enough history, Goobi can also check up to 12 returning commenters’ timelines without scrolling. A check can use up to 24 data lookups and score up to 18 additional posts. You may see fewer than five if there aren’t enough good matches.

Choose **Draft** to review and edit a suggestion. You decide what to write and post. Goobi never follows, likes, sends messages or publishes on your behalf. **Showed up** holds replies and mentions. **Replies** opens the wider queue. [How ranking works](docs/flows/reciprocity.md)

**Platform limits** · The optional integrations read website content and add interface elements. They are independent of X and LinkedIn. Only enable integrations you have authorization to use. Review [X’s automation rules](https://help.x.com/en/rules-and-policies/x-automation) and [LinkedIn’s extension restrictions](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions). Account restrictions are possible. A third-party API subscription does not establish permission from a platform. Free mode works with both integrations off.

## Update or troubleshoot

- **Update** by replacing the contents of the same folder with the new ZIP contents. Open `chrome://extensions`, click Goobi’s reload arrow, and refresh open X or LinkedIn tabs. Unpacked builds do not update automatically. Removing the extension can erase local settings and history.
- **Missing manifest** usually means you selected the ZIP, a parent directory, or the full source download. Select the folder where you can see `manifest.json`.
- **No suggestions yet?** Use **Try a sample** in Free mode. For automatic picks, check your provider billing, saved focus, signed-in X account and pause state. A new account won’t have returning-commenter history yet.
- **Questions or bugs** go to [GitHub Issues](https://github.com/JohnRiceML/tab-butler/issues). Omit keys, private messages and identifying screenshots. See [security reporting](SECURITY.md).

## Build from source

Use Node.js 20 or newer and Git. From a terminal run

```sh
git clone https://github.com/JohnRiceML/tab-butler.git
cd tab-butler
npm run setup
npm run verify
```

Load `extension/dist/` in Chrome. Run `npm run package:chrome` with zip and unzip installed to rebuild the download. Development builds can include a local settings seed. Never distribute a watch build or commit your keys.

[Handoff](HANDOFF.md) · [Release checks](docs/RELEASE-CHECKLIST.md) · [Architecture](docs/ARCHITECTURE.md) · [Feature guides](docs/flows/README.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

The repository retains its original name, Tab Butler. The legacy [CLI](cli/README.md) and parked proxy are separate from the browser download.
