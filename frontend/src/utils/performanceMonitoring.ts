/**
 * Performance Monitoring Utilities for STS1 Platform
 * Client-side performance tracking and error reporting
 */

// Performance monitoring setup
if (typeof window !== 'undefined') {
  // Monitor long tasks
  if ('PerformanceObserver' in window) {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.entryType === 'longtask') {
            console.warn('Long task detected:', entry);
            // TODO: Send to monitoring service
          }
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch (error) {
      console.warn('Performance observer not supported:', error);
    }
  }

  // Monitor memory usage
  if ('memory' in performance) {
    setInterval(() => {
      const memory = (performance as any).memory;
      if (memory.usedJSHeapSize > memory.jsHeapSizeLimit * 0.9) {
        console.warn('High memory usage detected:', memory);
        // TODO: Send to monitoring service
      }
    }, 30000); // Check every 30 seconds
  }
}

export {};