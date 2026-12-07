import { createBrowserRouter } from 'react-router-dom'
import AppLayout from '../layouts/AppLayout'
import RequireAdmin from '../providers/RequireAdmin'
import LoginPage from '../../features/auth/LoginPage'
import DashboardPage from '../../features/dashboard/DashboardPage'
import NewCalculationPage from '../../features/calculations/NewCalculationPage'
import ExcelImportPage from '../../features/calculations/ExcelImportPage'
import HistoryPage from '../../features/history/HistoryPage'

const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    element: <RequireAdmin />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: '/',
            element: <DashboardPage />,
          },
          {
            path: '/calculations/new',
            element: <NewCalculationPage />,
          },
          {
            path: '/calculations/import',
            element: <ExcelImportPage />,
          },
          {
            path: '/history',
            element: <HistoryPage />,
          },
        ],
      },
    ],
  },
])

export default router
