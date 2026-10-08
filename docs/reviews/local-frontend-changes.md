# Local frontend change reconciliation

All 22 files in this layer from the original 51-file local change set were examined
against GitHub main `726cc8d614c257e0f9743a511ece01746c757693`. The local source HEAD was
`615be453261892e314caa2d54f6815bba8d3925b`. Each row records the disposition of its local change.

The user requested two full PRs and previously specified “without demo”. This PR carries the
remaining applicable changes and preserves the later production implementation wherever local
files described superseded behavior. There is no database model change or migration in this
remaining change set; current SDU account identity work is already on main.

| Original local file | Disposition |
|---|---|
| `.env.example` | Frontend PR: keep the API base empty for same-origin proxy requests; retain all current backend and SDU settings. |
| `CLAUDE.md` | Frontend PR: document production API checks and no shared demo credentials. |
| `README.md` | Frontend PR: production proxy default and explicit local overrides; demo walkthrough excluded by user instruction. |
| `docs/design/account-settings.md` | Name/privacy composition already updated in main; frontend PR updates account-menu name policy. |
| `docs/design/student-profile.md` | Account name from separately authorized /auth/me is already implemented and documented on current main. |
| `frontend/index.html` | Frontend PR: use the new square transparent favicon with the existing PNG/iOS fallback. |
| `frontend/public/brand/bytan-mark.svg` | Frontend PR: carry the locally updated vector mark. |
| `frontend/public/brand/favicon.svg` | Frontend PR: include the new square SVG favicon. |
| `frontend/qc-preview.html` | Temporary mock preview excluded by “without demo”; original source is explicitly marked not committed. |
| `frontend/qc-preview.tsx` | Temporary seeded-cache mock preview excluded by “without demo”; preserve its local snapshot only. |
| `frontend/src/components/AccountMenu.tsx` | Frontend PR: name above email and workspace trigger, trim blank values and preserve fallback identity. |
| `frontend/src/components/AppLayout.tsx` | This old shell was removed from current main; migrate name wiring into the current assistant workspace rather than resurrecting a second shell. |
| `frontend/src/features/profile/ProfileDialog.tsx` | Name and SDU-only read-only profile/account settings already implemented on current main; retain current tabs and session behavior. |
| `frontend/src/features/profile/ProfileOverview.test.tsx` | Current profile tests already cover saved and missing account names plus the live profile composition. |
| `frontend/src/features/profile/ProfileOverview.tsx` | Current profile already composes account identity with pseudonymous profile data. |
| `frontend/src/features/profile/ProfileSummary.tsx` | Three-way reconciliation produces no change: local account-name behavior already present in current main. |
| `frontend/src/pages/LoginPage.tsx` | Current /auth/methods-driven SDU login retained; local demo link excluded by “without demo”. |
| `frontend/src/pages/RegistrationAssistantPage.css` | Old stacked-demo layout applies only to the superseded demo workspace; retain current responsive pane switching and resizable live workspace. |
| `frontend/src/pages/RegistrationAssistantPage.test.tsx` | Retain current saved-chat, guided-question, live draft and schedule tests instead of replacing them with older mock/demo cases. |
| `frontend/src/pages/RegistrationAssistantPage.tsx` | Frontend PR: migrate account-name wiring into current live workspace; retain guided questions, saved chats and API-backed draft canvas instead of the older demo rewrite. |
| `frontend/src/routes/index.tsx` | Keep current protected live routes; anonymous demo route excluded by “without demo”. |
| `frontend/vite.config.ts` | Frontend PR: production proxy default, explicit local override compatibility and strict port selection. |
