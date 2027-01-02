# ILH textbook content standard — draft for academic review

Use one main English Markdown reading per weekly lesson, with H2/H3 headings, worked examples, meaningful diagrams, practical prompts and numbered HTTPS source links. Keep Try, Quiz and Lab separate. Preserve approved specifications, CLO references, assessment requirements and independent study hours; formative activity is not formal attainment. Align with applicable RUPP OBE requirements and ACM/IEEE CC2020 Appendix D.3.3 (p. 133) as disciplinary guidance.

## Authoring and QA
- Verify each claim against official technical documentation; cite close to the relevant text and list direct source links and access dates.
- Use original explanations and runnable examples, and distinguish mock simulations from actual systems.
- Use authentic screenshots or original illustrations with caption, source, permission/license and alt text; redact sensitive information. Until governed media storage and security review are implemented, use links to authoritative illustrations and existing flow diagrams, not automatic external image requests.
- Default to one main reading, bounded at 12,000 characters. Use the full time allocation for active reading, prediction, coding, checking and reflection. This is not a new institutional workload policy.
- Optional YouTube video blocks belong in the main reading. Insert a verified HTTPS single-video link using the lecturer editor, with a title and an after-watching activity. Identify the source/creator, duration and relevant outcome in nearby text; verify captions or provide an accessible equivalent. Include watching time within existing approved SLT, not as extra required time. Do not treat viewing as grade, attendance or CLO attainment evidence.
- Only explicit `youtube` fenced blocks render as players in rich readings; ordinary links remain links and arbitrary HTML remains inert. The player is click-to-load using YouTube privacy-enhanced mode, no autoplay, origin-only referrer, sandboxed cross-origin frame, and a separate external fallback link. Privacy-enhanced mode is not zero tracking. Check actual embeddability, permissions, network access, and applicable RUPP privacy/learning-resource policies before publication. No third-party player requests before opt-in. Never paste student data into video metadata.
- Existing schema retains five formative MCQs; prefer scenario/application questions, with distinct options and feedback. Keep answer keys lecturer-only. Expanding the quiz count requires separate compatibility review.
- Validate code, mobile rendering, accessible links and the formal curriculum mapping. Review the lesson before creating a version and publishing to a test offering. No automatic release to real classes.

## WEF201 reference pilot
Week 1: Web engineering in the AI era, CLO1 and CLO4, 180 minutes approved independent study. The companion chapter is a candidate, not a published lesson. Do not alter A01 or course-spec records. Upgrade Weeks 2–6 only after review of the reference chapter.

## YouTube authoring syntax (ILH-YT-R1)

Use the Insert YouTube video button in a reading text editor; the generated Markdown is portable and the shared Preview uses the student renderer. Place the cursor on a line outside a code block. The example below uses a synthetic ID, not an approved teaching resource.

```youtube
url: https://www.youtube.com/watch?v=AbCdEF_123-
title: Synthetic example
activity: Explain the concept in your own words.
```

Supported inputs include standard watch URLs, youtu.be, Shorts and single-video embed URLs. Tracking parameters and author-provided player options are discarded. Invalid blocks remain literal code. Choose an appropriate video and accessible alternative before saving a new reviewed library version; never overwrite or republish current pilot v4. Actual provider playback and privacy/academic review are release gates; automated browser tests use a mocked provider frame.
