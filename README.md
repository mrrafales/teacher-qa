# Teacher Dashboard

Create questions, show them on the board with a QR code and timer, and read student responses. Everything is saved in the Google Sheet.

## Setup
1. Set up the script first (see `AppsScript/README.md`).
2. Paste the web app URL as `API_URL` near the top of `src/App.jsx`.
3. Put the contents of this folder at the top level of its GitHub repository.
4. In Vercel, import the repository with the **Vite** preset and deploy.

## Good to know
- Sign in with the `TEACHER_PASSWORD` set in the script. **Never put the password in this code**, because anyone who opens the site can read the code.
- You stay signed in until you close the browser tab or sign out.
- The timer at the top is the default. Typing minutes on a question changes only that question.
- Closing a question stops new answers but keeps the existing ones. You can reopen it at any time.
- The board shows how many students have answered and updates about every 10 seconds.
- If a student answers twice under the same name and workshop, their latest answer is shown first.
- Deleting a question also deletes its responses.
- The QR code on the board opens that question directly. If the student app moves, update `STUDENT_APP_URL` in `src/App.jsx`.
- Responses can be filtered by Workshop A or B. Answers with no workshop appear only under All.
