import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@mantine/core/styles.css'
import { MantineProvider, createTheme } from '@mantine/core'
import './index.css'
import AuthApp from './auth/AuthApp.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MantineProvider defaultColorScheme="light" theme={createTheme({
      primaryColor: 'cyan', defaultRadius: 'md',
      fontFamily: 'Inter, system-ui, sans-serif',
      components: { Button: { defaultProps: { size: 'sm' } }, NativeSelect: { defaultProps: { size: 'sm' } } }
    })}>
      <AuthApp />
    </MantineProvider>
  </StrictMode>,
)
