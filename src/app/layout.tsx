import type { Metadata, Viewport } from 'next';
import { Inter, Saira_Condensed } from 'next/font/google';
import './globals.css';

const inter = Inter({ variable: '--font-text', subsets: ['latin'] });
const saira = Saira_Condensed({ variable: '--font-display', subsets: ['latin'], weight: ['600', '700'] });

export const metadata: Metadata = {
  title: 'The Poll Pool',
  description: 'Pick the winner of every NFL, NBA, MLB and NHL regular-season game before opening day. One free pool, everyone in it.',
};

export const viewport: Viewport = {
  themeColor: '#07090d',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${inter.variable} ${saira.variable}`}>
      <body>{children}</body>
    </html>
  );
}
