# Application guidance AI request contract

The guided application screen previously sent four synthetic draft-field names. The ordinary tutor route correctly rejected those names because they were not fields in the original step. A configured model alone would therefore not have repaired application guidance.

The guided screen now submits an explicit `application_guide` intent with the displayed application version and an empty draft-field map. Only the exact unchanged built-in Japan application steps may use this intent. The server constructs bounded context from the student's saved programme, goal, personal choices, own selected work and authorized official sources. Ordinary tutor requests retain their existing field whitelist and payload.

The question stores the context snapshot and its basis hash. Reads, worker execution and account export recheck that basis; changed or deleted sources and changed personal context invalidate the saved answer. Language changes are checked using the original snapshot language. Idempotency, concurrent-question protection, independent-practice acknowledgement, provider availability, price/budget checks and unknown-usage holds remain in force. Tutoring does not create an attempt or complete the application.

Complete account backups now accept the existing official-research record type. Restoring unfinished research stops it explicitly, without recreating background jobs or automatically calling a provider or fetching public pages. Completed research and valid saved guidance remain readable after restoration.

Export also removes derived requirement quotations and extracted source metadata from research records whose originals were deleted or whose task-specific consent was revoked. Still-authorized research remains unchanged. Revoking task consent does not erase the owner's original material from their separate library backup.

## Runtime configuration and verification limits

This same owner-private cloud Site still has no `OPENAI_API_KEY` entry in its environment metadata. Historical project evidence records real AI use; the newer cloud Site has not inherited that connection. Local development secrets are deliberately not included in a production build. No replacement key was created, no secret was read into conversation and no real model request was made.

The owner account's price table was saved with the officially verified GPT-5.4 mini standard text prices on 2026-11-18: USD 0.75 input, USD 0.075 cached input and USD 4.50 output per million tokens. Source: https://developers.openai.com/api/docs/models/gpt-5.4-mini . Single-run and monthly limits remain unset; this price-only change does not enable paid calls. Search/audio prices remain unset.

The browser security host gate blocked opening the native ChatGPT Site-management page. No alternate browser, proxy or other route was attempted to bypass that block. The owner must privately migrate the existing connection in Site settings and choose the cost limits before a real authenticated model response can be verified. This release must not be described as a finished AI product.

Validation uses actual request handlers and an isolated SQLite queue with synthetic provider/network fixtures. It can establish request, persistence and privacy behavior, but cannot establish live provider credentials, live model behavior or student learning outcomes.

The historical `scripts/completion/backup-contract-test.mjs` could not run to its assertions because its hard-coded Git tree `5170bc617f7718b4f78dfccccf539f24cf4aa547` is absent from this checkout. This is recorded as blocked, not passed; current export/preview/restore behavior is tested against the real current handlers instead.

Passed: new application tutor integration 89; tutor API 61 and runtime 18; tutor UI 61; application guide API 84 and UI 107; account import 146; product backup 11; guide regression 350 with 54 renders; access policy 833; internationalization 249; TypeScript and diff checks. These counts are assertions in isolated fixtures, not real students or real provider calls.

The adjacent Skill-library screenshot records the current non-personal catalogue UI. It does not demonstrate a live AI response.
