// Vercel Speed Insights initialization
// This script initializes Speed Insights for tracking Core Web Vitals
// Documentation: https://vercel.com/docs/speed-insights/quickstart

export function initSpeedInsights() {
  // Speed Insights will only be active when deployed to Vercel
  // The tracking happens automatically via the Vercel platform
  if (typeof window !== 'undefined') {
    // Initialize the Speed Insights queue
    window.si = window.si || function () {
      (window.siq = window.siq || []).push(arguments);
    };
    
    // Note: When deployed to Vercel, the script will be automatically injected
    // at /_vercel/speed-insights/script.js
    // For local development, Speed Insights will be inactive (which is expected)
    
    console.log('[Speed Insights] Initialized - metrics will be collected when deployed to Vercel');
  }
}
