/**
 * Main Layout Component for STS1 Platform
 * Application shell with navigation and content area
 */

import React from 'react';
import { Outlet } from 'react-router-dom';
import { Box, Container } from '@mui/material';

const Layout: React.FC = () => {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* Header/Navigation will be added here */}
      <Box component="header" sx={{ bgcolor: 'primary.main', color: 'white', p: 2 }}>
        STS1 Digital Signature Platform
      </Box>
      
      {/* Main content area */}
      <Box component="main" sx={{ flex: 1, py: 3 }}>
        <Container maxWidth="xl">
          <Outlet />
        </Container>
      </Box>
      
      {/* Footer */}
      <Box component="footer" sx={{ bgcolor: 'grey.100', p: 2, textAlign: 'center' }}>
        © 2025 STS1 Platform. All rights reserved.
      </Box>
    </Box>
  );
};

export default Layout;