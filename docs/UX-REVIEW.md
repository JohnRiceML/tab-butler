# Goobi 0.2.0 user journey review

The first task is to assemble a manageable list and choose who deserves attention today. The local list and the connected copilot have different sources. The UI identifies which one is active.

| Journey | Friction found | Change | Check |
| --- | --- | --- | --- |
| Install | Git, Node and a terminal stood between a new user and the first screen. | A direct ZIP includes the manifest at its root, an icon, and no development settings. | Clean Chrome for Testing profile from the extracted ZIP |
| First minute | Setup asked for keys before showing value. | Free mode opens immediately with Try a sample, batch entry and an optional AI setup link. | Clean-profile launch, empty-key validation, keyboard-accessible controls |
| Find five people | New users lack an engagement history. | Free mode prioritizes stars. The connected dock explains feed-only picks, current progress, unavailable providers and partial results. | Local list, cold-start, history and provider tests |
| Choose a post | Repeated authors used up the list. Accidental skips could trigger extra lookups. | One person per slot, visible evidence, local replacement and undo. | Sample completion, skip, replacement, undo and reopen in Chrome |
| Write a reply | A short draft could attach a statistic to the wrong noun. | Reject ambiguous counts on multi-figure posts and try a grounded alternative. | Two live failure cases covered in the draft tests |
| Review and post | Scripted Follow and prefilled composer links blurred the handoff. | Profile links and explicit copy controls leave social actions to the user. | Manual action regression suite |
| Come back tomorrow | A refreshed panel could overwrite work in progress. | Saved stars, local-day reset, persisted connected picks, settings protection and explicit account checks. | Star order after reload and day-boundary tests |

## What still needs field testing

- Five first-time users should try the install unaided. Record where they stop, whether they can explain the two modes and how long it takes to finish a first pick. No analytics are bundled.
- Check real provider onboarding with independently authorized accounts, including expired credentials, quotas and partial history. A clean-profile test with no keys cannot establish these outcomes.
- The GitHub build requires desktop Chrome Developer mode and manual updates. Site markup, third-party access and platform restrictions can change independently of this release.
