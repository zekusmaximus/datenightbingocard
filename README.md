# 2026 Date Bingo

A romantic date tracking bingo game for couples built with Supabase, React, and TypeScript.

## Features

- **5×5 Bingo Grid**: Track 25 date ideas with your partner
- **Anonymous Auth**: No passwords required - just a couple code
- **Photo Uploads**: Add memories to completed dates (max 3 per date)
- **Memory Book PDF**: Generate a beautiful keepsake PDF of completed dates
- **Offline Support**: PWA with offline capabilities
- **Storage Management**: 250MB photo storage limit per board

## Tech Stack

- **Frontend**: Vite + React + TypeScript
- **Styling**: Tailwind CSS with custom romantic theme
- **State Management**: Zustand
- **Backend**: Supabase (Postgres DB + Auth + Storage)
- **PDF Generation**: @react-pdf/renderer
- **PWA**: vite-plugin-pwa

## Setup Instructions

### Prerequisites

- Node.js v18+
- npm or bun
- Supabase account

### 1. Clone the Repository

```bash
git clone https://github.com/your-repo/date-bingo.git
cd date-bingo
```

### 2. Install Dependencies

```bash
npm install
# or
bun install
```

### 3. Set Up Supabase

1. **Create a new Supabase project** at [supabase.com](https://supabase.com/)
2. **Get your project credentials** from Project Settings > API
3. **Create a `.env` file** in the root directory with your Supabase credentials:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-anon-public-key
VITE_SUPABASE_PROJECT_ID=your-project-ref
```

4. **Run the database migration**:

```bash
# Install Supabase CLI if you haven't
npm install -g supabase

# Link to your project
supabase link --project-ref your-project-ref

# Run the migration
supabase db push
```

### 4. Run the Development Server

```bash
npm run dev
# or
bun run dev
```

The app will be available at `http://localhost:8080`

### 5. Build for Production

```bash
npm run build
# or
bun run build
```

## How to Use

### Creating a Board

1. Click "Start New Board" on the welcome screen
2. You'll be automatically signed in anonymously
3. A unique couple code will be generated
4. Share this code with your partner to join the same board

### Joining a Board

1. Enter your partner's couple code in the "Join existing" section
2. You'll have access to the same board and can collaborate

### Managing Dates

- **Add a date idea**: Tap any empty square and add a title
- **Complete a date**: Tap "Mark as Completed" to unlock notes, ratings, and photos
- **Add memories**: After completion, add notes, vibe rating (1-5 hearts), and photos

### Regenerating Couple Code

1. Go to Settings
2. Click "Regenerate Code"
3. Confirm the action
4. The old code will stop working - share the new code with your partner

### Storage Management

- Each board has a 250MB photo storage limit
- Photos are compressed before upload
- Storage usage is shown in Settings

## Database Schema

The application uses the following Supabase tables:

- **boards**: Main board information with couple codes
- **board_members**: Tracks which users belong to which boards
- **squares**: The 25 bingo squares with date information
- **photos**: Photo attachments for completed dates

## Security

- **Row-Level Security (RLS)**: All database access is protected by RLS policies
- **Anonymous Auth**: Users sign in anonymously without passwords
- **Storage Policies**: Photo storage uses RLS to ensure only board members can access photos

## Deployment

### Supabase Configuration

1. Enable Row-Level Security on all tables
2. Set up the storage bucket `date_bingo_photos` as private
3. Configure the RLS policies from the migration file

### Frontend Deployment

The app can be deployed to any static hosting service:

```bash
npm run build
# Deploy the dist/ folder to Vercel, Netlify, Cloudflare Pages, etc.
```

## Troubleshooting

### Common Issues

**"Invalid couple code" when joining**:
- Make sure the code is entered correctly (case-insensitive)
- The board creator must have created the board first

**Photos not uploading**:
- Check if the square is marked as completed
- Verify you haven't reached the 250MB storage limit
- Ensure you have internet connectivity

**PDF generation fails**:
- Make sure you have at least one completed date
- Check browser console for errors
- Try a different browser if issues persist

## Contributing

Pull requests are welcome! Please follow the existing code style and add tests for new features.

## License

MIT License - see LICENSE file for details.
