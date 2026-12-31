# Resume Garage

Keep one generic resume and a bank of every bullet point you have written. Make a version for each
job and swap in the bullets that suit it.

Local only for now. The portfolio's deploy publishes `dist/`, so nothing in this folder goes online.

## Use it

Open `index.html` in a browser. There is nothing to install.

- **Saving:** automatic, in this browser's local storage. Clearing site data deletes it, so use
  **Save backup** now and then. The copy at `file://` and the one at `localhost` are separate.
- **Privacy:** no accounts, no network. The page's own security policy blocks connections.
  Backups hold your real details, so keep them out of git (`*backup*.json` is ignored here).
- **Matching:** paste a job post and bullets are sorted by the words they share with it. It is plain
  word matching, not AI.

## Files

```
core.js    data and rules, no DOM (see the comment at the top for the shape)
app.js     everything on screen
style.css  the look, and the print layout that makes the PDF
```

Tests: `e2e/demos/resume-garage.spec.ts`.
