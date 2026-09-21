# RAG — and when not to

**Do not build a vector database because "AI projects need RAG".** For BYTAN it would be
architecture theatre, and at the defence someone will ask what it retrieves that a SQL query does
not.

## The rule

| Data | Shape | Use |
|---|---|---|
| Course catalog | structured | a tool, backed by a query |
| Sections and time slots | structured | a tool |
| Prerequisites | a graph | a tool over `app/domain/eligibility` |
| Transcript, credits | structured, private | a tool |
| Timetables | computed | a tool over `app/domain/timetable` |
| Long university registration regulations | unstructured prose, too large for static context | retrieval is defensible |
| Advisor documentation, policy PDFs | same | retrieval is defensible |

Structured data belongs behind tools. Semantic search over a course catalog returns courses that
*sound* similar, which is exactly the wrong answer to "what am I eligible for" — and it will
happily return a course that does not exist this semester.

## If retrieval is genuinely needed

The bar is: the text is large, unstructured, changes rarely, and no query could answer the question.
Then:

- retrieve into the context as **quoted source with an identifier**, never as free-floating facts;
- the assistant cites which document and section an answer came from;
- retrieved policy text never overrides a tool result about this student;
- it is still not a source of eligibility verdicts — it explains a rule, the engine applies it;
- add eval cases for "the retrieved passage does not answer the question", where the correct
  behaviour is to say so.

## Before adding it

Write down, in the Jira issue: which question cannot be answered by a tool, why, and what the
retrieval corpus is. If that paragraph is hard to write, the answer is a tool.
