# Sunrise Grammar School: mobile web app

A phone-first web app for students, guardians, teachers and the school office.
Runs on Cloudflare Workers (free plan) with a D1 database. No build step.

## What's inside

Five tabs on the bottom bar. What each person sees depends on their role.

| Tab | Students and guardians | Teachers | School office (admin) |
|---|---|---|---|
| **Home** | Greeting, attendance %, fees due, latest notices, lessons, homework | Quick actions, latest posts | Pending approvals, fees due, quick actions |
| **Learn** | Video lessons, homework, timetable | Same, plus post, edit and delete lessons and homework | Same as teachers, for every class |
| **Notices** | School and class notices | Read | Post notices to everyone or one class |
| **Progress** / **Class** | Attendance calendar, results with GPA, fees | Roll call and marks entry | Same as teachers, for every class |
| **More** | Profile, my class, log out | Profile, my classes | People, Classes, Students, Guardians, Exams, Fees |

It installs to the home screen like an app, works in dark mode, and opens the app shell offline.

## First-time setup

You need Node.js and a free Cloudflare account.

```bash
npm install
npx wrangler login
npx wrangler d1 create sunrise          # paste the database_id into wrangler.jsonc
npm run db:remote                       # creates the tables
npm run deploy
```

### Create the first admin

```bash
npx wrangler d1 execute sunrise --remote --command "INSERT INTO users (login,name,role) VALUES ('01XXXXXXXXX','Your Name','admin')"
```

Open the site, choose **First-time sign up**, enter that number and a password. Then approve yourself:

```bash
npx wrangler d1 execute sunrise --remote --command "UPDATE users SET status='active' WHERE login='01XXXXXXXXX'"
```

### Setting up the school (all inside the app, More tab)

1. **Classes & subjects**: add classes, add subjects, assign a teacher to each subject.
2. **Students**: tap **Admit student**. Enter the name, phone number or school ID, class, section, roll number and consent date.
   Optionally add the guardian's phone number (and name, if new). The student and guardian accounts are created for you, already placed in the class and linked.
3. The student or guardian opens the app, chooses **First-time sign up**, and enters the same number with a new password.
   Their class is already assigned. You approve them once in **People** (a red badge on More and Home shows who is waiting).
4. **People**: add teachers (and anyone else) the same way: name, number, role. They sign up, you approve.
5. **Exams**: create an exam. Teachers enter marks. Publish when ready.

Fees charged to a class reach every admitted student straight away, even before they sign up.

A teacher can only post video lessons or homework for subjects assigned to them, so step 2 matters.

## Posting a video lesson

Learn → Videos → **New lesson**. Pick the class and subject, add a title, and paste the YouTube link
(on YouTube: Share → Copy). Links from youtu.be, youtube.com/watch, Shorts, Live and embed all work.
If a video's owner disabled embedding, students can still tap **Open in YouTube**.

## Already deployed an older version?

Run `npm run db:remote` once. `schema.sql` is safe to run again and only adds what is missing
(older databases were missing the posts, attendance, exams, marks and fees tables, which breaks lesson posting).
`schema2.sql` is gone: everything is in `schema.sql`.

## Try it on your computer with demo data

```bash
npm install
npm run db:local && npm run seed:local   # demo accounts, password: sunrise123
npm run dev                               # http://localhost:8787
```

Demo logins: admin `01700000001`, teacher `01700000002`, student `01700000003`, guardian `01700000004`.
Never run the seed against the remote database.

## Automatic deploys (optional)

Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets on GitHub.
Every push to `main` then deploys.

## Project layout

```
src/worker.js        login, sessions, admin API
src/features.js      posts, attendance, marks, exams, fees, records, home summary
schema.sql           database tables (safe to re-run)
scripts/seed.mjs     demo data for local development
public/index.html    app entry
public/css/app.css   design system (light and dark)
public/js/app.js     shell, router, bottom navigation
public/js/ui.js      shared components: sheets, toasts, forms, video thumbnails
public/js/views/     login, home, posts (Learn and Notices), work (Class and Progress), more, admin
public/sw.js         offline app shell
```
