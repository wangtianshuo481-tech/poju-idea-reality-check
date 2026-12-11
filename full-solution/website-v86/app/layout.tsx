import type { Metadata, Viewport } from 'next';
import {PRODUCT_NAME} from '../lib/product-brand';
import './globals.css';
export const metadata:Metadata={title:PRODUCT_NAME,description:'Find a way forward, learn through practice, and turn experience into your own methods.',icons:{icon:'/favicon.svg'}};
// the page reaches the phone's safe area (the bottom bar pads itself) and shrinks with the soft keyboard
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',interactiveWidget:'resizes-content'};
// suppressHydrationWarning on html and body only: browser extensions (seen 2026-11-15: jd-enabled, monica-id) add attributes
// to these two tags before React loads; it covers their own attributes, not anything inside the page.
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="und" suppressHydrationWarning><body suppressHydrationWarning>{children}</body></html>;}
