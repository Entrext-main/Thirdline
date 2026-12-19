# Thirdline landing page

Static landing page for Thirdline ("It's a deal."). Plain HTML, CSS and JavaScript. No build step and no dependencies.

## Structure

```
index.html            page markup
api/waitlist.js       serverless function that saves waitlist sign-ups
package.json          dependency for the function (@neondatabase/serverless)
css/style.css         all styles
js/main.js            interactions, advisors data, match demo, waitlist forms
assets/hero.mp4       hero background video
assets/hero-poster.jpg
assets/advisors/      advisor photos
assets/logos/         company logos for the "worked and built at" strip
```

## Run locally

Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server 8000
```

Then visit http://localhost:8000

## Deploy with GitHub Pages

1. Create a new repository on GitHub and upload these files to the `main` branch (the repository root should contain `index.html`).
2. Go to **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
4. After a minute the site is live at `https://<your-username>.github.io/<repository-name>/`.

Netlify and Vercel also work: drag the folder in, no settings needed.

## Waitlist database (Neon Postgres on Vercel)

Both waitlist forms (the hero and the one near the bottom) ask only for a **LinkedIn profile URL** and whether the person is a **founder** or wants to **help others** (stored as `advisor`). Everything else is read from the LinkedIn profile. They POST to `/api/waitlist` (`api/waitlist.js`), a Vercel serverless function that saves the sign-up using the `DATABASE_URL` environment variable.

- **Setup:** connect your Neon database to the Vercel project (Storage / Integrations). That adds `DATABASE_URL`. Make sure it is enabled for Production and Preview, then redeploy.
- **Table:** on the first request the function creates `waitlist` if it does not exist and migrates an older version of the table (the earlier name/email layout) automatically. Old rows are kept; their `linkedin_url` is empty.
- **Columns:** `id`, `role` (`founder` or `advisor`), `linkedin_url` (normalised to `https://www.linkedin.com/in/<handle>`), `created_at`.
- **Duplicates:** the same LinkedIn profile can sign up once per role. Repeats are ignored and the person sees "You're already on the list."
- **Validation:** the link must be a linkedin.com/in/... profile. Pasting without `https://` or `www` works.
- **View entries:** in the Neon SQL editor run `SELECT * FROM waitlist ORDER BY created_at DESC;`
- **Local testing:** `npm install`, `vercel env pull .env.local`, then `vercel dev`. Opening `index.html` directly cannot reach the API.
- **Spam:** a hidden honeypot field filters simple bots. For heavy traffic, add rate limiting or a captcha.

## Things to update before launch

- **Advisors:** edit the `EXPERTS` array at the top of `js/main.js`. Each advisor's LinkedIn URL is in `u`. Make sure each person has agreed to appear. Replace the photos in `assets/advisors/` with better ones.
- **Companies strip:** the logos in `assets/logos/` were cropped from LinkedIn screenshots and are small. Replace them with official logo files for a sharper result, and make sure you are comfortable showing each company.
- **Match demo:** the matches are samples. The questions are in the `MQ` array in `js/main.js`.
- **Hero video:** replace `assets/hero.mp4` and `assets/hero-poster.jpg`. Keep the video short, muted and under a few MB.

## Brand

Colors: ink `#1B1B1F`, spark lime `#A6E24B`, leaf `#3F7A17`, mist `#F4F6F0`. Fonts: Bricolage Grotesque and Inter (loaded from Google Fonts).
