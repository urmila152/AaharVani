import { Analytics } from '@vercel/analytics/next'
import { Geist, Geist_Mono, Noto_Sans, Noto_Sans_Bengali, Noto_Sans_Tamil } from 'next/font/google'
import type { Metadata, Viewport } from 'next'

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })
const notoSans = Noto_Sans({ subsets: ['latin', 'devanagari'], variable: '--font-noto-sans' })
const notoSansBengali = Noto_Sans_Bengali({ subsets: ['bengali', 'latin'], variable: '--font-noto-bengali' })
const notoSansTamil = Noto_Sans_Tamil({ subsets: ['tamil', 'latin'], variable: '--font-noto-tamil' })
import './globals.css'

export const metadata: Metadata = {
  title: 'AaharVani — Your Ration, Your Rights',
  description: 'A multilingual voice and receipt assistant helping Indian citizens understand their Public Distribution System ration entitlements.',
  generator: 'v0.app',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#090e1b',
  userScalable: true,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body className={`${geistSans.variable} ${geistMono.variable} ${notoSans.variable} ${notoSansBengali.variable} ${notoSansTamil.variable} font-sans antialiased`}>
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
