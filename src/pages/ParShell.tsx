import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ParTabs } from './Pars'

// Shared shell for /pars routes · keeps the Request/Overview tabs mounted
// and crossfades the page content instead of flickering on every switch.
export default function ParShell() {
  const { pathname } = useLocation()
  const showTabs = pathname === '/pars' || pathname === '/pars/new'
  const active = pathname === '/pars/new' ? 'request' : 'overview'

  return (
    <div>
      {showTabs && <ParTabs active={active} />}
      <motion.div
        key={pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        <Outlet />
      </motion.div>
    </div>
  )
}
