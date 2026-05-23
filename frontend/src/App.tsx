import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import './App.css'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isCheckingSession, setIsCheckingSession] = useState(true)
  const navigate = useNavigate()
  const location = useLocation()

  const checkSession = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/me`, {
        credentials: 'include',
      })

      setIsAuthenticated(response.ok)

      if (response.ok && location.pathname === '/login') {
        navigate('/', { replace: true })
      }

      if (!response.ok && location.pathname !== '/login') {
        navigate('/login', { replace: true })
      }
    } catch {
      setIsAuthenticated(false)

      if (location.pathname !== '/login') {
        navigate('/login', { replace: true })
      }
    } finally {
      setIsCheckingSession(false)
    }
  }

  useEffect(() => {
    checkSession()
  }, [location.pathname])

  const handleLogin = () => {
    window.location.href = `${API_BASE_URL}/auth/strava`
  }

  const handleLogout = async () => {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    })

    setIsAuthenticated(false)
    navigate('/login', { replace: true })
  }

  if (isCheckingSession) {
    return (
      <main className="shell auth-shell">
        <section className="card auth-card">
          <p className="eyebrow">CoffeeRunr</p>
          <h1>Checking session...</h1>
        </section>
      </main>
    )
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <main className="shell auth-shell">
            <section className="card auth-card">
              <p className="eyebrow">CoffeeRunr</p>
              <h1>Sign in</h1>
              <p className="lede">Use your Strava account to get into the app.</p>

              <button type="button" className="primary-button" onClick={handleLogin}>
                Continue with Strava
              </button>
            </section>
          </main>
        }
      />
      <Route
        path="/"
        element={
          isAuthenticated ? (
            <main className="shell home-shell">
              <section className="card hero-card">
                <p className="eyebrow">Home</p>
                <h1>Welcome back</h1>
                <p className="lede">
                  You are signed in with Strava. Your dashboard can live here.
                </p>

                <div className="home-actions">
                  <button type="button" className="primary-button">
                    View workouts
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleLogout}
                  >
                    Log out
                  </button>
                </div>
              </section>
            </main>
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="*"
        element={<Navigate to={isAuthenticated ? '/' : '/login'} replace />}
      />
    </Routes>
  )
}

export default App
