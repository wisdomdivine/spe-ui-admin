# SPE UI — Admin Operations Portal

The centralized administrative management and operations control center for the Society of Petroleum Engineers, University of Ibadan Student Chapter (SPE UI). Designed for chapter executives, committee directors, and system administrators to manage event attendance, student elections, email campaign queues, publications CMS, and member directories.

[![Next.js](https://img.shields.io/badge/Next.js-16.2-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-blue?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Database%20%26%20Auth-3ecf8e?style=flat-square&logo=supabase)](https://supabase.com/)

---

## Features

### 1. Event Registrations and Attendance Tracking
- **Live Attendee Registry**: Real-time table monitoring all registrants for Industry Week and academic conferences.
- **5-Day Attendance Verification**: Checkbox claiming system across all 5 event days for on-site accreditation.
- **Rapid Ticket and Code Search**: Instant search matching names, emails, departments, contact numbers, and access codes (`SPE-XXXXXX`).
- **Data Export**: Export attendee rosters directly to formatted CSV and Excel formats.
- **Attendee Metrics**: Summary counters for total registrants, active SPE members, and waitlisted guests.

### 2. Digital Elections Administration
- **Candidate and Ballot Management**: Create and configure positions, register candidates, and organize ballot layouts.
- **Voter Roster Control**: Whitelist eligible student voters by matriculation number and name.
- **Live Results Dashboard**: Real-time graphical visualization of cast ballots and vote distributions using Recharts.
- **Audit and Fraud Prevention**: Strict single-vote enforcement and verification mechanisms.

### 3. Publications and Content Management (CMS)
- **Rich Text Editor**: Integrated TipTap WYSIWYG editor supporting custom headings, image embeds, links, text formatting, and alignments.
- **Blog Publishing**: Manage technical articles, chapter updates, and news with draft and published states.
- **Media Asset Library**: Upload, organize, and manage media assets stored securely in Supabase Storage.

### 4. Email Campaign and Queue Dispatcher
- **Batch Email Processing**: Queue-backed bulk email dispatcher with rate limiting and automated retry mechanisms.
- **Campaign Analytics**: Tracking pixel infrastructure capturing email open rates and link click-through telemetry.
- **Admin Transactional Alerts**: Configuration for instant registration alerts and chapter notifications.

### 5. Chapter Leadership and Team Directory
- **Executive Spotlight Manager**: Showcase executive board members, committee leads, bios, and LinkedIn profiles.
- **Role Assignment**: Manage internal administrator access and editorial privileges.

### 6. Sponsorship and Submissions Management
- **Prospectus Lead Capture**: Review corporate sponsorship brochure download requests and contact inquiries.
- **Student Resource Submissions**: Moderate class notes, resource submissions, and study materials.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Core Library**: React 19
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4
- **Rich Text Editor**: TipTap (StarterKit, Image, Link, CharacterCount)
- **Data Visualization**: Recharts
- **Document and Sheet Exports**: jsPDF, jspdf-autotable, XLSX
- **Authentication**: Jose (JWT), BcryptJS, Next.js Proxy/Middleware
- **Database**: Supabase PostgreSQL with Supabase SSR
- **Email Delivery**: Nodemailer (SMTP)
- **Icons**: Lucide React

---

## Getting Started

### Prerequisites

- **Node.js**: `v20.x` or higher
- **npm**, **pnpm**, or **yarn**
- A configured **Supabase** project instance

### 1. Clone the Repository

```bash
git clone https://github.com/wisdomnova/spe-ui-admin.git
cd spe-ui-admin
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env.local` file in the root directory:

```env
# Public URL
NEXT_PUBLIC_SITE_URL=http://localhost:3001

# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# JWT Session Authentication
JWT_SECRET=your-secure-jwt-secret-key

# Email Dispatcher (SMTP)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
```

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or configured port) in your browser.

### 5. Production Build

```bash
npm run build
npm run start
```

---

## Project Architecture

```
spe-ui-admin/
├── app/
│   ├── api/                   # Admin API Handlers
│   │   ├── auth/              # Admin login, logout, and session verification
│   │   ├── events/            # Event and registration management endpoints
│   │   ├── elections/         # Elections, candidates, and live results
│   │   ├── blogs/             # TipTap CMS publication routes
│   │   ├── email-queue/       # Email queue processing and retry handlers
│   │   ├── analytics/         # Telemetry and engagement tracking
│   │   ├── media/             # Supabase storage media uploads
│   │   └── team/              # Executive directory and spotlight API
│   ├── events/                # Event manager and /events/registrations table
│   ├── elections/             # Elections setup and vote tally dashboard
│   ├── blogs/                 # Blog post CMS editor and list
│   ├── email-analytics/       # Email telemetry and campaign stats
│   ├── media/                 # Chapter media library
│   ├── sponsors/              # Sponsorship lead intake log
│   ├── team/                  # Executive directory manager
│   ├── leaderboard/           # Game answers moderation and scores
│   └── page.tsx               # Admin analytics overview dashboard
├── components/                # Modular admin UI components
│   ├── Editor.tsx             # TipTap WYSIWYG rich text editor
│   ├── Sidebar.tsx            # Global admin sidebar navigation
│   └── TopNav.tsx             # Admin user profile and session bar
├── lib/                       # Utility and backend helpers
│   ├── auth.ts                # Jose JWT authentication and cookie helpers
│   ├── mailer.ts              # Bulk email queue and dispatcher
│   └── supabase.ts            # Server-side Supabase SSR client
└── middleware.ts              # Route protection and session gatekeeper
```

---

## Security Architecture

- **Session Protection**: Encrypted HTTP-only cookies storing Jose JWT tokens to prevent XSS credential theft.
- **Service Role Isolation**: Supabase Service Role operations executed solely within server route handlers with elevated security policies.
- **Input Sanitization**: Password hashing via BcryptJS with salted rounds and strong payload validations.

---

## Society of Petroleum Engineers — University of Ibadan

- **Public Portal**: [spe-ui](https://github.com/wisdomnova/spe-ui)
- **Live Website**: [spe-ui.vercel.app](https://spe-ui.vercel.app)
- **Chapter**: University of Ibadan Student Chapter (#SPEUI)

---

## License

This project is developed and maintained for the Society of Petroleum Engineers, University of Ibadan Student Chapter. All rights reserved.
