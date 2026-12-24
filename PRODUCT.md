# Coding Labs

Colleges use Coding Labs to teach programming, run Python practicals and maintain academic records.

Every college follows the same workflow. Each gets its own subdomain, accounts and private records. The full product is open source, including college administration.

## Who can do what

| Role | Responsibilities |
| --- | --- |
| Platform admin | Create colleges, assign subdomains, invite the first college admin and manage grading costs, limits and upgrades. Cannot view student records, submissions or grades. |
| College admin | Manage faculty, courses and batches. Assign instructors to specific courses and batches. |
| Faculty | Manage enrollment and edit shared course content. Schedule assignments and grade work only for assigned batches. |
| Student | Access enrolled courses, practice Python, submit assignments and view personal results. |

Platform admins sign in separately. Each college account belongs to one college. Users set a password through a one-time email invitation. Any email domain is allowed. CSV imports are optional.

## Courses and batches

- A batch is a group of students taking one or more courses.
- Adding a student to a batch enrolls them in every course it takes. Record who changed enrollment.
- Removing a student revokes batch access. Keep their submissions and grades.
- Reuse courses across academic years. Any assigned instructor can edit shared modules.
- Modules contain Markdown notes, links, files and assignments. All teaching materials are available from enrollment.
- When a batch finishes a course, archive it for that batch. Students retain read-only access to their work, grades and the latest teaching materials.

## Assignments

- Each assignment contains one or more Python problems using standard input and output. Only the standard library is supported.
- Faculty set opening times and deadlines per batch. There is no personal timer.
- Publishing locks the problems, tests and marks. Later edits apply only to future publications.
- Students can run samples, supply custom input and answer prompts in the browser.
- Coding requires a computer. Other workflows support phones.

## Drafts and deadlines

- Allow one active editor per student per assignment. Taking over on another device makes the old editor read-only. Keep unsynced work there for copying.
- Students can edit and practice offline. Show “Device only”, “Syncing” or “Synced”. Show “Synced” only after the server confirms that exact text. Sync automatically on reconnect.
- Students submit all problems together once. Confirm receipt immediately. Grade in the background.
- At the deadline, submit the latest server-saved drafts automatically. Warn students that local-only changes are excluded. Students who never started receive zero.
- Faculty can reopen an individual submission. Keep the original and record the reason. After the deadline, require a new deadline and apply the same automatic submission rule.
- Faculty can assign earlier work to late joiners with individual deadlines.

## Grading

- Faculty assign marks to each sample or hidden test, including zero. Output must match exactly, including spaces and line breaks.
- Faculty can override the final assignment score. Keep the original score and require a student-visible explanation.
- Faculty can exclude a faulty test for everyone affected. Remove its marks from the maximum and recalculate scores. Preserve overrides, cap them at the new maximum and flag them for review.
- Faculty release results immediately after grading, after the deadline or manually for each assignment.
- Show the total, problem scores, test verdicts, faculty feedback and override explanation. Keep hidden inputs and expected outputs private.
- Course percentage equals published marks earned divided by published marks available, multiplied by 100. Show no percentage when no marks are available.
- Export a CSV grade sheet with student details, assignment marks, totals and percentages.

## Grading interruptions

- The platform pays for grading and tracks monthly usage by college.
- At the limit, pause grading. Practice and submissions stay open. Resume when the limit resets or increases. Waiting uses no retries.
- Retry service failures up to three times. If all retries fail, leave the submission ungraded and flag it for faculty review. A service failure never earns a zero.

## First-release defaults

- Exclude past work from a late joiner's grade until faculty assign it.
- If every test is excluded, flag the assignment for review.
- Leave plagiarism detection, student activity monitoring and additional languages out of the first release.
