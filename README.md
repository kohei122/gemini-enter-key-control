# Gemini Enter Key Control (by marusin)

A Chrome and Edge extension that controls Enter key behavior in Gemini, Gemini Enterprise, Gemini Notebook (formerly NotebookLM), Google Chat, Google Flow, and Google Search AI Mode. Google Chat inside Gmail is also supported.

## Features

- Press Enter to insert a newline  
- Press Shift + Enter to send your message  
- Supports Ctrl, Cmd, and combined send key modes
- Supports Gemini Notebook on both `notebook.google.com` and the legacy `notebooklm.google.com` domain
- Supports the Google Chat web app and Google Chat inside Gmail

## Service controls

- The popup and the in-extension welcome page show separate switches for all six services. The popup also has the master switch. Existing service choices are retained on update.
- The master switch temporarily stops all handling while retaining service selections and optional site permissions.
- A service switched off leaves the site's native keyboard behavior intact. Static scripts remain installed on existing supported hosts, but skip handling and cancel their pending input/focus actions.

## Current Google Flow (optional)

- Existing `labs.google/fx` Flow support remains enabled by default. Current Flow at `https://flow.google.com/project/<project-id>` requires separate optional site access.
- Use the **Google Flow** switch in Shift+Enter mode to grant current Flow access. Opening settings never requests a permission. The optional permission is prompted only when enabling the service; declining does not grant access.
- Turning Flow off stops both hosts, unregisters the current Flow script, and releases only the Flow site permission. Revoking access externally disables current Flow without changing the legacy selection.
- The dedicated isolated script handles only a focused, unique ProseMirror editor inside `flow-rich-text-editor` and `flow-base-prompt-box`, with one submit button in that same box. Other or ambiguous editors are ignored.
- Plain Enter dispatches synthetic Shift+Enter so Flow creates its own line break. In Shift+Enter mode, a real Shift+Enter synchronously focuses the same box's submit button without cancelling the key's native default action; no synthetic send click is used. There are no DOM-editing or alternative-send fallbacks. IME, repeat-key, and synthetic-event guards prevent duplicate handling.
- Current Flow intervenes only in the Shift+Enter-only send mode. Other modes (including both-key and Mac Command modes) disable the popup Flow controls without changing saved selections or site access. Switching back restores availability. The updated native handoff and popup behavior were verified by the user in Windows/Chrome. Mac behavior is not verified. The older Flow implementation and its Mac limitations are unchanged. Google UI changes can require future selector updates.

## Google Search AI Mode (optional)

- Enable Google AI Mode in the popup and allow access to `https://www.google.com/*`. This access is optional; existing services do not require it.
- Shares the existing master switch and send-key mode, including Mac Cmd shortcuts.
- Controls only a focused AI Mode conversation textarea on `/search` with `udm=50` and a unique nearby text-send button. Regular Search, feedback fields, and voice-send controls are excluded.
- Turning the AI Mode option off stops handling, removes its dynamic script registration, and releases the optional site permission. Revoking site access also disables the option.
- Uses an isolated content script; no input is collected, stored, logged, or sent to an external service by the extension.
- Initial support is limited to `www.google.com`. Other entry URLs (including `/ai` before redirection) and changed or ambiguous composer structures are left untouched.
- The focused, editable AI Mode textarea is matched to a single nearby text-send button (`data-xid="input-plate-send-button"`) within six ancestors. Its maximum length is not used to identify it. Ambiguous inputs and voice buttons remain excluded.
- After reloading/updating the extension during local testing, reload existing Google tabs before testing the new version.

## Google Chat

- Plain Enter inserts a newline, and the selected send shortcut sends the message.
- Settings are shared with Gemini, Gemini Notebook, and Google Flow.
- Supports regular direct messages, group direct messages, and standard space composers that use the supported composer structure.
- Supports Google Chat loaded inside Gmail through its `chat.google.com` frame.
- Gmail email composition, reply, search, subject, and forwarding fields remain outside the extension's scope.
- Google Meet chat is currently not supported.
- Detects the editor and send controls from stable DOM attributes rather than translated UI labels.
- Advanced message editing and rich-text-specific behavior are not separately guaranteed.

## Benefits

- Write longer prompts without accidental sending  
- Improve typing comfort and control  
- Reduce mistakes when editing messages  

## Privacy

- No data collection  
- No external communication  
- Runs on supported pages and frames; optional access for Google Flow, Google Search AI Mode, and Gemini Enterprise is managed separately. Store rating and marusin tools links open only when clicked.

## Installation

1. Download from Chrome Web Store  
2. Enable the extension  
3. Start using Gemini with improved input behavior  

## Changelog

### 1.7.1

- Revise localized short descriptions and store listing wording to avoid keyword lists. No functional or permission changes from the 1.7.0 review build.

### 1.7.0

- Add Gemini Enterprise at enterprise.gemini.google.com as the sixth supported service. It is off by default; host access is requested only when you enable it.
- Keep service settings visible in the popup and add an in-extension welcome page with shared settings and keyboard practice. The welcome page opens automatically only for a new install, not on update.
- Localize the extension UI in 20 languages and provide browser-specific store rating links and a link to marusin tools.
- Current Google Flow keeps its existing Shift+Enter-only behavior.


### GEKC-AIM-01 (1.6.13 candidate, not released)

- Fixed Google Search AI Mode Enter handling after the composer maximum length changed. This narrow fix does not change permissions, settings, or other services.

### 1.6.4
- Added per-service switches and optional current Google Flow support, with separate host permissions and script lifecycle management.
- Added opt-in Google Search AI Mode support with optional site access and dedicated dynamic content scripts.
- Added permission management and an enable/disable option in all seven UI languages.
- Preserved existing service injection and key handling, with no new required host permissions.
- Added tests for AI Mode composer safety, shortcuts, IME, permissions, script lifecycle, and popup behavior.

### 1.6.3
- Fixed Gemini Notebook send shortcuts for the current chat composer DOM.
- Finds the unique send button only inside the focused chat textarea's nearby message container, without depending on translated labels.
- Rejects disconnected, disabled, or ambiguous send controls and excludes source discovery fields.
- Preserved existing newline, IME, repeat-key, and Windows/macOS shortcut handling.

### 1.6.1
- Added support for Google Chat inside Gmail.
- Kept Gmail email composition, reply, search, subject, and forwarding fields outside the extension's scope.
- Improved frame-specific Google Chat detection.
- Improved compatibility and stability.

### 1.6.0
- Added support for the Google Chat web app at `chat.google.com`.
- Plain Enter inserts a newline, and the selected shortcut sends the message.
- Supports regular direct messages, group direct messages, and standard space composers.
- Added safeguards for IME input, suggestion UI, and repeated key events.
- Uses language-independent composer and send-button attributes to improve multilingual compatibility.
- Google Chat in Gmail is not included.

### 1.5.1
- Added support for the new Gemini Notebook domain, `notebook.google.com`.
- Kept compatibility with the legacy `notebooklm.google.com` domain during the transition.

### 1.5.0
- Added Google Flow support.
- On Windows, Google Flow supports Shift+Enter, Ctrl+Enter, both-key mode, and Shift+Ctrl+Enter sending modes.
- Plain Enter inserts a newline, and focus returns to the prompt editor after sending.
- Send shortcuts are blocked during generation so they do not activate the stop button.
- Command+Enter and Shift+Command+Enter are currently unsupported in Google Flow on macOS. This limitation does not affect the existing Mac shortcuts on Gemini.
- Detects Google Flow inputs and generation buttons from nearby DOM structure without depending on UI language labels.

### 1.4.1
- Updated NotebookLM references to Gemini Notebook, formerly NotebookLM.
- Updated app descriptions, README, and multilingual UI text.

### 1.4.0
- Improved Gemini send button detection based on the input/composer DOM structure.
- Added language-independent signals to improve compatibility across multilingual Gemini UI environments.
- Reduced the risk of incorrectly detecting upload, microphone, mode selector, sidebar, menu, feedback, or other unrelated buttons.
- Removed broad document-level button search for Gemini send button detection.

### 1.3.1
- Improved send shortcut compatibility for Gemini in many non-Japanese UI languages.
- Improved send button detection for multilingual Gemini UI labels.
- Adjusted send button detection to avoid feedback, comment, and report buttons.

### 1.3.0
- Improved IME handling for Japanese, Chinese, Korean, and other composition-based input methods.
- Fixed duplicate content script initialization to prevent repeated newline handling.
- Added a clearer note that the browser's built-in Gemini side panel is not supported.

### 1.2.2
- Added Spanish localization
- Added Brazilian Portuguese localization
- Added Traditional Chinese localization

### 1.2.1
- Added Cmd+Enter support for Mac users
- Added Shift+Cmd+Enter send mode
- Added Mac-only Cmd support to the existing Shift/Ctrl send modes
- Shows Cmd send key options only on macOS
- Fixed Gemini send button detection when the sidebar is open

### 1.2.0
- Added support for the Gemini Notebook, formerly NotebookLM, chat input
- Improved Enter key handling for Gemini Notebook, formerly NotebookLM
- Kept Gemini Notebook, formerly NotebookLM, source search fields outside the extension's control

### 1.1.5
- Updated popup description text
- Updated localized app descriptions

### 1.1.4
- Added collapsible secondary settings in popup
- Moved language/version/other extensions link into secondary area

### 1.1.3
- UI improvements

### 1.1.1
- Current release

## Developer

Developed by Marushin

Run local regression checks with `node tests/local_logic_test.js`, `node tests/google_ai_mode_test.js`, and `node tests/service_controls_test.js`.
Before release, verify the installed extension in Chrome: permission accept/deny, master and AI Mode toggles, revocation, restart/update, existing tabs, normal Search/AI Mode transitions, all shortcut modes, IME confirmation, held keys, and feedback/voice controls. Automated DOM mocks do not establish live browser compatibility.

## Note

- This extension depends on Gemini's internal UI/event behavior, so future Gemini UI changes may affect functionality.

## Browser regression tests

Run `npm ci` and `npx playwright install chromium`, then `npm run test:unit`, `npm run test:browser`, or `npm run test:all`.
The initial browser-test introduction added 35 tests; this is a historical count, not the current suite size. Browser tests load the shipping extension into bundled Chromium against local mock fixtures, without contacting Google services. Current commands and test definitions are in [package.json](package.json) and [tests/playwright/](tests/playwright/).
See [Playwright Mock DOM tests](tests/playwright/README.md) for service scope, URL interception, historical regression evidence, and limits.
