# Veedea Dashboard

Admin dashboard and door scanner for the Veedea website. It is a separate project that uses the **same Supabase database**.

## What is inside
Overview · Scan tickets · Films · Featured film · Website images · Journal · Partner cinemas · Veedea events ·
Screenings · Orders & tickets (filters, CSV export, refunds, resend email) · Customers · Ticket design ·
Enquiries (notes, demand by city, email notices) · Staff & roles · Activity log · Contact & social · My account

Roles: Owner, Super Admin, Movie Manager, Cinema Manager, Ticket Manager, Support Manager, Gate Staff.
The database enforces them (row-level security); hiding menu items is only for convenience.

## Setup, in order

### 1. Database (files are in the website project, `supabase/migrations`)
In Supabase → SQL Editor, run each file **once, one at a time, in order**:
`0001`, `0002`, `0003`, `0004`, `0005`, `0006`, `0007`.
`0006` must be run on its own before `0007`. If you already ran 0001–0005, run only 0006, then 0007.

### 2. Your owner account
1. Supabase → Authentication → Users → **Add user** (your email, a strong password, "auto confirm").
2. SQL Editor: `select public.bootstrap_owner('you@yourdomain.com');`

Only one owner can exist. Also turn **off** "Allow new users to sign up" (Authentication → Sign In / Providers),
since nobody registers themselves yet.

### 3. Deploy to Vercel
1. Push this folder to its own GitHub repository and import it in Vercel (framework: Vite).
2. Add these environment variables, then deploy:

| Name | Value | Secret? |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL | no |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable / anon key | no |
| `VITE_SITE_URL` | your website address, e.g. `https://veedea.vercel.app` | no |
| `SUPABASE_URL` | same project URL | no |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role / secret key | **yes** — never prefix with `VITE_` |

Changing a `VITE_` value needs a redeploy.

### 4. First run
Sign in, then: add a cinema or event → add a screening → **Publish** it → buy a ticket on the website with a
Paystack test card → open **Scan tickets** on your phone and scan it. Scan it again: it must say **Used**.

## Local development
    cp .env.example .env     # fill in the values
    npm install
    npm run dev              # http://localhost:8090  (creating staff needs `vercel dev` or the deployed site)
    npm test

## Things to know
- **Refunds:** send the money back in Paystack first, then press *Mark refunded* here. The dashboard does not move money.
- **Emails** are sent by the website (it needs Resend and a verified domain). Until then they wait in a queue.
- **Scanner** needs the phone's camera permission and an internet connection. Typing the printed `VT-…` reference also works.
- Images are resized in the browser to WebP before upload.
