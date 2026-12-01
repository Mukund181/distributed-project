import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  icons: { icon: '/icon.svg' },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: 'Loop — Watch live, share moments',
  description:
    'Watch live creators, join the chat, or start a stream of your own.',
  openGraph: {
    title: 'Loop — Watch live, share moments',
    description: 'Fresh streams, real-time chat, and moments worth sharing.',
    type: 'website',
    images: [{ url: '/og.png', width: 1760, height: 921, alt: 'Loop live video and community' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Loop — Watch live, share moments',
    description: 'Fresh streams, real-time chat, and moments worth sharing.',
    images: ['/og.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
