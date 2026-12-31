# Resume Garage

Keep one generic resume and a bank of every bullet point you have written. Make a version for each
job and swap in the bullets that suit it.

Local only for now. The portfolio's deploy publishes `dist/`, so nothing in this folder goes online.

## Use it

Open `index.html` in a browser. There is nothing to install.

- **Saving:** automatic, in this browser's local storage. Clearing site data deletes it, so use
  **Save backup** now and then. The copy at `file://` and the one at `localhost` are separate.
- **Privacy:** nothing leaves your computer unless you press "Rate bullets with STAR" (below).
  Backups hold your real details, so keep them out of git (`*backup*.json` is ignored here).
- **Matching:** paste a job post and bullets are sorted by the words they share with it. It is plain
  word matching, not AI.

## STAR ratings

Claude can rate each bullet on Situation, Task, Action and Result, say what to fix and suggest a
rewrite. It needs an API key and the local server (Node 20.12 or newer).

1. Make a key at https://platform.claude.com/keys/api-keys.
2. In the repository's top folder, create a file called `.env` holding `ANTHROPIC_API_KEY=your-key`.
   Git ignores it. Never put the key anywhere else in this repository, which is public.
3. Run `npm install` once, then `npm start`, and open http://localhost:8081/resume-garage/.

Bullets you wrote with the page opened as a file are not there: move them with Save and Open backup.

- **What is sent:** bullet text and the job title. Names, contact details and employers are not, unless
  a bullet mentions them.
- **What it costs:** each press is billed to your key. Only new or edited bullets are sent.
- **The score:** Claude judges each part as missing, hinted or clear. The page adds them up out of 10:
  action and result are worth 4 each, situation and task 1 each.
- **Rewrites** are told not to invent facts. They leave `[blanks]` for you to fill in. Check them anyway.

## Files

```
core.js    data and rules, no DOM (see the comment at the top for the shape)
app.js     everything on screen
star-server.js  the local route that calls Claude (prompt, model and limits)
style.css  the look, and the print layout that makes the PDF
```

Tests: `e2e/demos/resume-garage.spec.ts`.
