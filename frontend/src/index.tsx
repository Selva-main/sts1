/**
 * Entry point for STS1 Digital Signature Platform Frontend
 * React application initialization with performance monitoring
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { reportWebVitals } from './utils/reportWebVitals';

// Performance monitoring
import './utils/performanceMonitoring';

// Global styles
import './index.css';

// Get root element
const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element not found');
}

// Create React root
const root = createRoot(container);

// Render app
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Performance monitoring
reportWebVitals((metric) => {
  // Send to analytics service
  console.log('Web Vital:', metric);
  
  // TODO: Send to monitoring service
  // analytics.track('web_vital', metric);
});

// Service worker registration
if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        console.log('SW registered: ', registration);
      })
      .catch((registrationError) => {
        console.log('SW registration failed: ', registrationError);
      });
  });
}