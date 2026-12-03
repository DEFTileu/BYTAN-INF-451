# Catalog and registration window

An administrator needs to correct a course for students and control when the BYTAN planner uses live offerings. Enter through **Profile → Account → Administration**, or visit `/admin`. The page links back to the workspace.

The registration window appears first. Its status reads **Open** or **Closed**. Closing switches BYTAN to preview planning. Opening uses the offerings available from SDU. A secondary button names the opposite action. Its state changes only after the server confirms the update.

The catalog follows. Search by code or title. Each result identifies the course by immutable code, title and credits. Edit inline and use **Save changes**, the primary action, to apply the changed fields to the BYTAN catalog. Changes apply across accounts and leave SDU records untouched.

Use workspace typography, surface and border tokens, the shared Button and Tag, labeled native inputs and React Router links. Use the account language (English, Russian or Kazakh). Stack fields at phone widths down to 360px. At larger widths align title and credits side by side. Keep controls at least 44px high.

While checking access, show a progress message. Send signed-out visitors to sign-in and other students to the workspace. An unavailable access check offers retry. Each panel loads independently and offers retry on read failure. Empty searches suggest another code or title. Empty catalogs explain there are no available records. Require a trimmed title of 1–200 characters and whole-number credits from 0 to 99. Show saving feedback, block duplicate submission and keep drafts on write errors. Announce success and window changes as status text and errors as alerts. Use natural keyboard order from navigation through the window, search and results.
