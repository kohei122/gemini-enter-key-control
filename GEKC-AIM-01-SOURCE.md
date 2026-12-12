# GEKC-AIM-01: 1.6.13 source candidate (not a release)

This source recovery is based on the preserved 1.6.12 distributable, not on
an assumed unpublished Git commit. Git main at c48d18c identified itself as
1.6.7 when the recovery was made. Relative to the archived 1.6.12 payload,
the reviewed 32-file candidate changes only google_ai_mode.js and the manifest
version. This source manifest excludes the store/unpacked identity fields
(`key` and `update_url`); the remaining values are identical to the review
manifest. It retains 20 package locales and the same permission policy.

- Preserved 1.6.12 archive SHA-256: `4d57a9bfe0544e7f43adea2288eb4451c8383e9e303f0b71fbf22aae45300f87`
- Reviewed 1.6.13 Google AI Mode script SHA-256: `b9cfbcedea61c719450c19a9ccbcacfa36facda514dd7be568032265f2a20118`
- Reviewed 1.6.13 manifest SHA-256: `4c36250f5618d8e33ca1ad20bf41c30069ad4d552b5c1e0e75aeff3396f7e556`
- Reviewed 32-file tree SHA-256: `166325f77c8594fc0699d6b36c4d482c61495c40c447514d0a5a2ced11d1da32` (UTF-8 compact sorted relative path to SHA-256 JSON, slashes normalized).

Windows user review passed for Google Search AI Mode. Emulator coverage does
not replace real service or native IME checks. The current published-package
source commit is not available in the local object store. An archived package
and user review do not establish Oops admission, FULL, Package Gate or Release
GO. Do not submit this source recovery as a release package.
