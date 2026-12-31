import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createRepository } from './data'
import './index.css'
import { applyLook, savedLook } from './lib/look'

applyLook(savedLook())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repository={createRepository()} />
  </StrictMode>,
)
